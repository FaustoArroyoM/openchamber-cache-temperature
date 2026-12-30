export function temperature(remaining, lifetime) {
  if (remaining <= 0) return 'cold';
  const share = remaining / lifetime;
  return share > 0.5 ? 'hot' : share > 0.2 ? 'warm' : 'cooling';
}
