// Mở sẵn mọi tab và nhóm menu để bài thử đọc được nội dung ở tab đang đóng.
// Việc bấm chuyển tab thật do hospital-ui.js và product-ui.js kiểm tra.
export function openTabs(browser) {
  const make = browser.newContext.bind(browser)
  browser.newContext = async (options) => {
    const context = await make(options)
    await context.addInitScript(() => {
      const open = () => {
        for (const x of document.querySelectorAll('[data-tp][hidden]')) x.hidden = false
        for (const x of document.querySelectorAll('.nav-list.shut')) x.classList.remove('shut')
      }
      new MutationObserver(open).observe(document, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['hidden', 'class'],
      })
    })
    return context
  }
  browser.newPage = async (options) => (await browser.newContext(options)).newPage()
  return browser
}
