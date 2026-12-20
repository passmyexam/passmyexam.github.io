// The standalone copy never sends course material or credentials to an API.
(() => {
  function explain() {
    show('访客版', '<p>你可以在这里整理课件、生成复习计划并下载结果。访客版不会将内容保存到云端，请在离开前下载需要的文件。</p>' +
      '<p>登录和查看个人存档请在新标签页打开完整版。当前课件会留在此页。</p>' +
      '<a href="../#login" target="_blank" rel="noopener noreferrer">打开完整版</a>')
  }
  $('#vault').onclick = explain
})()
