module.exports = async function registerHelpers(hexo) {
  const { groupTimeline } = await import('./presentation.mjs');
  hexo.extend.helper.register('commit_timeline', groupTimeline);
};
