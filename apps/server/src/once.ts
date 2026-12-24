/**
 * The same function, but each thing is read only once: asked about the same one again, it gives the answer it gave then.
 * Made anew in each call of the function that uses it and never kept longer, as rights, names and contents change.
 */
export function once<K, V>(read: (of: K) => V): (of: K) => V {
  const known = new Map<K, V>();
  return (of) => {
    if (!known.has(of)) known.set(of, read(of));
    return known.get(of) as V;
  };
}
