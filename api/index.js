const fetch = require('node-fetch');

module.exports = async (req, res) => {
  const protocol = req.query.protocol;
  const target = req.query.target;

  if (!['http', 'https'].includes(protocol)) {
    return res.status(400).send('Invalid protocol.');
  }

  if (!target || typeof target !== 'string') {
    return res.status(400).send('Missing target URL.');
  }

  let targetUrl;

  try {
    // Vercel 会将路径中的 https:// 规范化为 https:/
    // 因此在这里重新补回 //
    targetUrl = new URL(`${protocol}://${target}`);

    if (targetUrl.username || targetUrl.password) {
      return res.status(400).send('URL credentials are not supported.');
    }

    // 转发用户附加的查询参数
    for (const [key, value] of Object.entries(req.query)) {
      if (['protocol', 'target'].includes(key)) continue;

      if (Array.isArray(value)) {
        value.forEach(item => targetUrl.searchParams.append(key, item));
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
        'User-Agent': req.headers['user-agent'] || 'Vercel-Proxy/2.0',
        'Accept': req.headers.accept || '*/*',
        'Accept-Language': req.headers['accept-language'] || '*'
      },
      timeout: 25000
    });

    const contentType = response.headers.get('content-type');

    if (contentType) {
      res.setHeader('Content-Type', contentType);
    }

    res.setHeader(
      'Cache-Control',
      'no-store, no-cache, must-revalidate'
    );

    res.statusCode = response.status;

    response.body.pipe(res);

    response.body.on('error', error => {
      console.error(error);

      if (!res.headersSent) {
        res.status(502).send('Upstream response error.');
      } else {
        res.destroy(error);
      }
    });

  } catch (error) {
    console.error('Proxy error:', error);

    if (!res.headersSent) {
      res.status(502).send('Proxy request failed.');
    }
  }
};
