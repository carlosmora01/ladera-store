// CloudFront Function (cloudfront-js-2.0): `www.` redirige al dominio raíz y un enlace profundo sirve index.html.

var WWW_HOST = /^www\.[a-z0-9-]+(\.[a-z0-9-]+)+$/;

// La consulta original: `a=1&b=2`, con una entrada por valor cuando una clave se repite.
function queryOf(querystring) {
  var parts = [];
  Object.keys(querystring).forEach(function (key) {
    var entry = querystring[key];
    var values = entry.multiValue ? entry.multiValue : [entry];
    values.forEach(function (item) {
      parts.push(key + '=' + item.value);
    });
  });
  return parts.length === 0 ? '' : '?' + parts.join('&');
}

// eslint-disable-next-line no-unused-vars
function handler(event) {
  var request = event.request;
  var uri = request.uri;
  var host = request.headers.host ? request.headers.host.value : '';

  if (WWW_HOST.test(host)) {
    return {
      statusCode: 301,
      statusDescription: 'Moved Permanently',
      headers: { location: { value: 'https://' + host.slice(4) + uri + queryOf(request.querystring) } },
    };
  }

  var lastSegment = uri.substring(uri.lastIndexOf('/') + 1);
  if (lastSegment === '' || lastSegment.indexOf('.') === -1) {
    request.uri = '/index.html';
  }
  return request;
}
