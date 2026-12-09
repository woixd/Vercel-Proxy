
const fetch = require('node-fetch');

/**
 * Vercel 通用 URL 代理
 *
 * 使用方式：
 * https://your-vercel-app.vercel.app/https://example.com
 *
 * 支持：
 * - HTTP / HTTPS
 * - GET 请求
 * - 转发目标网址的查询参数
 * - 保留目标网站的 HTTP 状态码
 * - 保留 Content-Type
 */

module.exports = async (req, res) => {
  // 从 Vercel 路由参数获取目标网址
  const target = req.query.target;

  if (!target || typeof target !== 'string') {
    return res.status(400).send(
      'Missing target URL. Example: /https://example.com'
    );
  }

  let targetUrl;

  try {
    targetUrl = new URL(target);

    if (!['http:', 'https:'].includes(targetUrl.protocol)) {
      return res.status(400).send('Only HTTP and HTTPS URLs are supported.');
    }

    if (targetUrl.username || targetUrl.password) {
      return res.status(400).send('URLs containing credentials are not supported.');
    }

    // 将代理入口后面的查询参数追加到目标网址
    for (const [key, value] of Object.entries(req.query)) {
      if (key === 'target') continue;

      if (Array.isArray(value)) {
        for (const item of value) {
          targetUrl.searchParams.append(key, item);
        }
      } else if (typeof value === 'string') {
        targetUrl.searchParams.append(key, value);
      }
    }
  } catch (error) {
    return res.status(400).send('Invalid target URL.');
  }

  try {
    const response = await fetch(targetUrl.toString(), {
      method: 'GET',
      redirect: 'follow',
      headers: {
        'User-Agent':
          req.headers['user-agent'] || 'Vercel-Proxy/2.0',
        'Accept':
          req.headers.accept || '*/*',
        'Accept-Language':
          req.headers['accept-language'] || '*'
      },
      timeout: 25000
    });

    // 返回目标服务器的内容类型
    const contentType = response.headers.get('content-type');

    if (contentType) {
      res.setHeader('Content-Type', contentType);
    }

    // 不缓存代理响应
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

    // 保留目标服务器的状态码
    res.statusCode = response.status;

    // 转发响应内容
    response.body.pipe(res);

    response.body.on('error', (error) => {
      console.error('Proxy stream error:', error.message);

      if (!res.headersSent) {
        res.status(502).send('Upstream response error.');
      } else {
        res.destroy(error);
      }
    });

  } catch (error) {
    console.error('Proxy request error:', error.message);

    if (!res.headersSent) {
      return res.status(502).send(
        'Proxy request failed: ' + error.message
      );
    }
  }
};
