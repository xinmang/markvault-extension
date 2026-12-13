/**
 * 书签文件解析器
 */

import type { ParsedBookmark } from '@/types/import'

/**
 * 解析 HTML 书签文件
 */
export function parseHtmlBookmarks(content: string): ParsedBookmark[] {
  const bookmarks: ParsedBookmark[] = []
  
  // 使用 DOMParser 解析 HTML
  const parser = new DOMParser()
  const doc = parser.parseFromString(content, 'text/html')
  
  // 递归解析书签
  function parseNode(node: Element, folderPath: string[] = []) {
    const children = node.children
    
    for (let i = 0; i < children.length; i++) {
      const child = children[i]
      if (!child) continue
      
      if (child.tagName === 'DT') {
        // 检查是否是文件夹
        const h3 = child.querySelector(':scope > H3')
        if (h3) {
          const folderName = h3.textContent?.trim() || 'Folder'
          // 查找下一个 DL
          const dl = child.querySelector(':scope > DL')
          if (dl) {
            parseNode(dl, [...folderPath, folderName])
          }
          continue
        }
        
        // 检查是否是书签
        const a = child.querySelector(':scope > A')
        if (a) {
          const href = a.getAttribute('HREF')
          const title = a.textContent?.trim() || href || ''
          
          // 跳过无效链接
          if (!href || href.startsWith('javascript:') || href.startsWith('data:')) {
            continue
          }
          
          // 获取标签
          const tagsAttr = a.getAttribute('TAGS')
          const tags: string[] = tagsAttr 
            ? tagsAttr.split(',').map(t => t.trim()).filter(Boolean)
            : []
          
          // 获取描述
          const dd = child.querySelector(':scope > DD') ??
            (child.nextElementSibling?.tagName === 'DD' ? child.nextElementSibling : null)
          const description = dd?.textContent?.trim()
          
          // 获取创建时间
          const addDate = a.getAttribute('ADD_DATE')
          const date = addDate ? new Date(Number(addDate) * 1000) : null
          const createdAt = date && Number.isFinite(date.getTime()) ? date.toISOString() : undefined
          
          bookmarks.push({
            title,
            url: href,
            description,
            tags,
            created_at: createdAt,
            folder: folderPath.length > 0 ? folderPath.join('/') : undefined
          })
        }
      } else if (child.tagName === 'DL') {
        parseNode(child, folderPath)
      }
    }
  }
  
  // 从根 DL 开始解析
  const rootDL = doc.querySelector('DL')
  if (rootDL) {
    parseNode(rootDL)
  }
  
  return bookmarks
}

/**
 * 检测是否为 TMarks 格式
 */
export function isTMarksFormat(content: string): boolean {
  try {
    const data = JSON.parse(content)
    
    // 检查 TMarks 特征字段
    return !!(
      (data.format === 'tmarks' || data.metadata?.source === 'tmarks') && // 新增的明确标识
      data.version && 
      data.bookmarks && 
      Array.isArray(data.bookmarks) &&
      (data.exported_at || data.tags || data.tab_groups)
    )
  } catch {
    return false
  }
}

/**
 * 解析 JSON 书签文件
 */
export function parseJsonBookmarks(content: string): ParsedBookmark[] {
  try {
    const data = JSON.parse(content)
    
    const entries = Array.isArray(data) ? data : data?.bookmarks
    if (!Array.isArray(entries)) return []

    return entries.filter(entry => entry && typeof entry === 'object').map(b => {
      const url = String(b.url || b.href || '').trim()
      // 兼容字符串标签和带 name 的标签对象，只保留导入所需的字段。
      const tags = Array.isArray(b.tags) ? b.tags.map((tag: unknown) => {
        const name = tag && typeof tag === 'object' && 'name' in tag ? tag.name : tag
        return typeof name === 'string' ? name.trim() : ''
      }).filter(Boolean) : []
      return {
        title: String(b.title || b.name || url),
        url,
        description: typeof b.description === 'string' ? b.description : undefined,
        tags,
        created_at: typeof b.created_at === 'string' ? b.created_at : undefined,
        folder: typeof b.folder === 'string' ? b.folder : undefined
      }
    })
  } catch {
    return []
  }
}

/**
 * 根据格式解析书签文件
 */
export function parseBookmarksFile(content: string, format: 'html' | 'json' | 'txt'): ParsedBookmark[] {
  if (format === 'html') {
    return parseHtmlBookmarks(content)
  } else if (format === 'json') {
    return parseJsonBookmarks(content)
  } else {
    // txt 格式：每行一个 URL
    return content
      .split('\n')
      .map(line => line.trim())
      .filter(Boolean)
      .map(url => ({
        title: url,
        url
      }))
  }
}
