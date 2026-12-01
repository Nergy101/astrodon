/** Read a `--name=value` CLI argument, falling back to a default. */
export function getArg(
  name: string,
  defaultValue: string,
  args: string[] = Deno.args,
): string {
  const arg = args.find((value) => value.startsWith(`--${name}=`));
  return arg ? arg.slice(name.length + 3) : defaultValue;
}
