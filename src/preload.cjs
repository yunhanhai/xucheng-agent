const { contextBridge, ipcRenderer } = require('electron')
const names = ['state', 'connect', 'invoke', 'settings', 'configure', 'magpie', 'stop', 'pick', 'folder', 'diagnostics', 'feedback']
contextBridge.exposeInMainWorld('agent', Object.fromEntries(names.map(name => [name, async (...args) => {
  const response = await ipcRenderer.invoke('agent:invoke', name, ...args)
  if (!response.ok) throw new Error(response.error)
  return response.value
}])))
