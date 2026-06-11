export function getThreadIdFromUrl(): string | null {
  const params = new URLSearchParams(window.location.search);
  return params.get('c');
}

export function setThreadIdInUrl(id: string | null) {
  const params = new URLSearchParams(window.location.search);
  if (id) {
    params.set('c', id);
  } else {
    params.delete('c');
  }
  const newUrl = `${window.location.pathname}${params.toString() ? '?' + params.toString() : ''}`;
  window.history.pushState({}, '', newUrl);
}
