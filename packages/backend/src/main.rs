use std::{collections::HashMap, sync::Arc};

use axum::{
    Router, ServiceExt,
    extract::{DefaultBodyLimit, Request},
    response::{Html, IntoResponse},
    routing::{delete, get, post},
};
use dotenv::dotenv;
use lock::SharedState;
use tokio::sync::Mutex;
use tower::Layer;
use tower_http::{
    compression::CompressionLayer,
    normalize_path::NormalizePathLayer,
    services::ServeDir,
};

#[macro_use]
extern crate lazy_static;

mod config;
mod csp;
mod health;
mod lock;
mod note;
mod status;
mod store;

#[tokio::main]
async fn main() {
    dotenv().ok();

    let shared_state = SharedState {
        locks: Arc::new(Mutex::new(HashMap::new())),
    };

    if !store::can_reach_redis() {
        println!("cannot reach redis");
        panic!("cannot reach redis");
    }

    let notes_routes = Router::new()
        .route("/", post(note::create))
        .route("/{id}", delete(note::delete))
        .route("/{id}", get(note::preview));
    let health_routes = Router::new().route("/live", get(health::report_health));
    let status_routes = Router::new().route("/status", get(status::get_status));
    let api_routes = Router::new()
        .nest("/notes", notes_routes)
        .merge(health_routes)
        .merge(status_routes);

    let index_path = format!("{}{}", config::FRONTEND_PATH.to_string(), "/index.html");
    let index_html = std::fs::read_to_string(&index_path)
        .unwrap_or_else(|_| panic!("cannot read index.html at {}", index_path));
    // SPA fallback: ServeDir serves real static files (200). For anything it
    // can't find we return index.html so the SvelteKit client-side router can
    // take over (/about, /note/<id>, ...). tower-http's not_found_service forces
    // a 404 status though, which breaks deep links, so we wrap the app in a
    // layer that rewrites that SPA 404 back to 200. /api routes are matched
    // before the fallback so they keep their real status codes.
    let serve_dir = ServeDir::new(config::FRONTEND_PATH.to_string())
        .not_found_service(get(move || std::future::ready(Html(index_html.clone()).into_response())));
    let app = Router::new()
        .nest("/api", api_routes)
        .fallback_service(serve_dir)
        // rewrite SPA 404 → 200 (deep links must return OK for the browser to render)
        .layer(axum::middleware::from_fn(spa_fallback_status))
        // Disabled for now, as svelte inlines scripts
        // .layer(middleware::from_fn(csp::add_csp_header))
        .layer(DefaultBodyLimit::max(*config::LIMIT))
        .layer(
            CompressionLayer::new()
                .br(true)
                .deflate(true)
                .gzip(true)
                .zstd(true),
        )
        .with_state(shared_state);

    let app = NormalizePathLayer::trim_trailing_slash().layer(app);

    let listener = tokio::net::TcpListener::bind(config::LISTEN_ADDR.to_string())
        .await
        .unwrap();
    println!("listening on {}", listener.local_addr().unwrap());
    axum::serve(listener, ServiceExt::<Request>::into_make_service(app))
        .await
        .unwrap();
}

/// Rewrite the SPA fallback's forced 404 back to 200 for non-/api paths.
///
/// `ServeDir.not_found_service` returns the index.html body but with status 404
/// (a tower-http limitation). Browsers/proxies may refuse to render a 404 body,
/// which breaks deep links like `/about` and `/note/<id>`. Since `/api` routes
/// are matched before the static fallback, any 404 reaching here from a
/// non-/api request is the SPA fallback and should be 200.
async fn spa_fallback_status(
    request: Request,
    next: axum::middleware::Next,
) -> axum::response::Response {
    let is_api = request.uri().path().starts_with("/api");
    let mut response = next.run(request).await;
    if !is_api && response.status() == axum::http::StatusCode::NOT_FOUND {
        *response.status_mut() = axum::http::StatusCode::OK;
    }
    response
}
