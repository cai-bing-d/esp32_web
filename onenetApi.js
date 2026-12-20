// OneNET 新版（BeyondLink）开放 API 封装
// 依据 docs/CLOUD_DESIGN.txt 第 7 节「方案 B」+ components/onenet/onenetAPI.txt
// 鉴权方式：产品鉴权（HMAC-SHA1），用于属性下发 / 属性查询。

const ONENET = {
  API_DOMAIN: 'https://iot-api.heclouds.com',
  PRODUCT_ID: 'Fxk338hIHN',
  DEVICE_NAME: 'ESP32S3',
  // 产品 AccessKey（base64），用于 API 鉴权，与设备密钥不同。
  ACCESS_KEY: '89N1W5dNS/tPET0nT2XBZ8+ZbT9Fo017tWt7BTWtdWk=',
  VERSION: '2022-05-01',
  METHOD: 'sha1',
  RES: 'products/Fxk338hIHN',
};

// base64 字符串 -> Uint8Array
function b64ToBytes(s) {
  const bin = atob(s);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

// Uint8Array -> base64 字符串
function bytesToB64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

// HMAC-SHA1（浏览器 Web Crypto API）
async function hmacSha1(keyBytes, message) {
  const key = await crypto.subtle.importKey(
    'raw', keyBytes, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return new Uint8Array(sig);
}

// 生成 authorization 头：
//   version=2022-05-01&res=<urlencoded>&et=<秒级时间戳>&method=sha1&sign=<urlencoded>
// sign = base64( HMAC-SHA1( base64decode(AccessKey), "{et}\n{method}\n{res}\n{version}" ) )
async function buildAuthorization() {
  const et = Math.floor(Date.now() / 1000) + 3600; // 1 小时后过期
  const strForSign = `${et}\n${ONENET.METHOD}\n${ONENET.RES}\n${ONENET.VERSION}`;
  const keyBytes = b64ToBytes(ONENET.ACCESS_KEY);
  const sig = await hmacSha1(keyBytes, strForSign);
  const sign = bytesToB64(sig);
  return 'version=' + ONENET.VERSION +
    '&res=' + encodeURIComponent(ONENET.RES) +
    '&et=' + et +
    '&method=' + ONENET.METHOD +
    '&sign=' + encodeURIComponent(sign);
}

// 通用请求
async function onenetRequest(path, method, body) {
  const authorization = await buildAuthorization();
  const headers = { 'Content-Type': 'application/json', 'Authorization': authorization };
  const opts = { method: method, headers: headers };
  if (body !== undefined) opts.body = JSON.stringify(body);
  const resp = await fetch(ONENET.API_DOMAIN + path, opts);
  return resp.json();
}

// 下发属性设置：params 为 {identifier: 直接值}，如 {dev_relay0: true}
function onenetSetProperty(params) {
  return onenetRequest('/thingmodel/set-device-property', 'POST', {
    product_id: ONENET.PRODUCT_ID,
    device_name: ONENET.DEVICE_NAME,
    params: params,
  });
}

// 查询所有属性最新值，返回数组 [{identifier, value, data_type, ...}]
async function onenetQueryProperty() {
  const q = 'product_id=' + encodeURIComponent(ONENET.PRODUCT_ID) +
    '&device_name=' + encodeURIComponent(ONENET.DEVICE_NAME);
  const r = await onenetRequest('/thingmodel/query-device-property?' + q, 'GET');
  if (r.code !== 0) throw new Error(r.msg || ('code=' + r.code));
  const data = r.data;
  return Array.isArray(data) ? data : ((data && data.list) || []);
}