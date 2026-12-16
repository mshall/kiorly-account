// CloudFront Function (viewer-request, runtime cloudfront-js-2.0) for the S3 + Origin Access Control origin of the Kiorly site.
// S3 has no directory index, so /ar/clinics/ and /ar/clinics become /ar/clinics/index.html. Files with an extension pass through untouched.
// Language in a shared link: the site's convention is the path prefix (/ar/..., /en/..., /fr/..., /es/...), and every page is written in its own language at build time.
// A link that carries ?lang=ar|en|fr|es on an unprefixed path (for example /pricing?lang=en or /?lang=ar) answers a 302 to the prefixed page (/en/pricing/),
// so a crawler that runs no script lands on the page in that language. Other parameters are kept. No prefix and no ?lang keeps today's behaviour.
// Not applied by this repository: the infrastructure owner attaches it to the distribution (see apps/kiorly-site/README.md).
function handler(event) {
  var request = event.request;
  var uri = request.uri;
  var qs = request.querystring || {};
  var ql = qs.lang && qs.lang.value;
  if ((ql === 'ar' || ql === 'en' || ql === 'fr' || ql === 'es') && !/^\/(ar|en|fr|es)(\/|$)/.test(uri) && uri.indexOf('.', uri.lastIndexOf('/')) === -1) {
    var rest = [];
    for (var k in qs) {
      if (k === 'lang') continue;
      var list = qs[k].multiValue || [qs[k]];
      for (var i = 0; i < list.length; i++) rest.push(list[i].value === '' ? k : k + '=' + list[i].value);
    }
    var path = uri === '/' ? '/' : (uri.endsWith('/') ? uri : uri + '/');
    return {
      statusCode: 302,
      statusDescription: 'Found',
      headers: { location: { value: '/' + ql + path + (rest.length ? '?' + rest.join('&') : '') }, 'cache-control': { value: 'public, max-age=300' } }
    };
  }
  if (uri.endsWith('/')) request.uri = uri + 'index.html';
  else if (uri.indexOf('.', uri.lastIndexOf('/')) === -1) request.uri = uri + '/index.html';
  return request;
}
