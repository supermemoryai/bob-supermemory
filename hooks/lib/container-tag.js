const { projectIdentity, projectName, repoTag } = require('../vendor/core.cjs');
const { loadProjectConfig } = require('./project-config');

function getNamespace(cwd) {
  const projectConfig = loadProjectConfig(cwd);
  return (
    projectConfig?.namespace ||
    projectConfig?.repoContainerTag ||
    process.env.SUPERMEMORY_REPO_TAG ||
    repoTag(cwd)
  );
}

module.exports = {
  getContainerTag: getNamespace,
  getNamespace,
  getProjectIdentity: projectIdentity,
  getProjectName: projectName,
};
