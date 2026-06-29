<script lang="ts">
	interface Props {
		label?: string
		value: string
		class?: string
		[key: string]: any
	}

	let { label = '', value = $bindable(), class: className = '', ...rest }: Props = $props()
</script>

<label>
	<small>
		{label}
	</small>
	<textarea class="box {className}" {...rest} bind:value></textarea>
</label>
