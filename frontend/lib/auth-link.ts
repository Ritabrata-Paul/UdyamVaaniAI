export function hasAuthLinkError(search: string, hash: string) {
  return [new URLSearchParams(search), new URLSearchParams(hash.slice(1))].some(params =>
    params.has("error") || params.has("error_code") || params.has("error_description"),
  );
}
