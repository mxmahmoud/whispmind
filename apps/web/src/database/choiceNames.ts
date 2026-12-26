import { OPTION_NAME_MAX, optionNameKey, OPTIONS_MAX, type SelectOption } from "@whispmind/shared";
import { newOption } from "./OptionPicker";

/** The options of a new column from their names, written one under the other or with commas between them: each once. */
export function optionsFrom(text: string): SelectOption[] {
  const options: SelectOption[] = [];
  for (const part of text.split(/[\n,]/)) {
    const name = part.trim().slice(0, OPTION_NAME_MAX).trim();
    if (!name || options.some((o) => optionNameKey(o.name) === optionNameKey(name))) continue;
    if (options.length === OPTIONS_MAX) break;
    options.push(newOption(name, options));
  }
  return options;
}
