module.exports = function recentCommits(activity, limit = 6) {
  const entries = Object.values(activity?.sources || {}).flatMap(source => source.commits || []);
  entries.sort((a, b) => Date.parse(b.timestamp || b.date) - Date.parse(a.timestamp || a.date) || a.sha.localeCompare(b.sha));
  const seen = new Set();
  return entries.filter(entry => {
    if (seen.has(entry.sha)) return false;
    seen.add(entry.sha);
    return true;
  }).slice(0, limit);
};
