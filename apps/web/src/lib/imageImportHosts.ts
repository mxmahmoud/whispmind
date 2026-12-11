import type { InstanceSettings } from "@whispmind/shared";

/** The host list as typed: one per line (commas and spaces separate too), empty lines dropped. */
export const hostList = (text: string) =>
  text
    .split(/[\s,]+/)
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);

/**
 * What the image import switch saves. Turned on, it takes the hosts typed and not saved yet along in the same change,
 * so that the list holds from the first moment instead of any public host.
 */
export function imageImportsChange(on: boolean, typedHosts: string | null): Partial<InstanceSettings> {
  return on && typedHosts !== null ? { imageImports: true, imageImportHosts: hostList(typedHosts) } : { imageImports: on };
}
