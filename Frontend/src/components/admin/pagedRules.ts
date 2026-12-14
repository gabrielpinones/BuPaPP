// Una acción saca de la zona cargada k ≤ pageSize filas: pedir la página actual y la siguiente
// cubre las que quedaron atrás, y las repetidas se descartan por clave.
export function pagesToFetch(page: number, drifted: boolean): number[] {
  return drifted ? [page, page + 1] : [page + 1];
}

export function mergeUnique<T>(
  prev: T[],
  incoming: T[],
  keyOf: (item: T) => string | number,
): T[] {
  const seen = new Set(prev.map(keyOf));
  const added = incoming.filter((item) => {
    const key = keyOf(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return [...prev, ...added];
}
