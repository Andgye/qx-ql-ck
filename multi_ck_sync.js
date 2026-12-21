/**
 * Quantumult X 多 APP Cookie 精准捕获 & 直传青龙 5701 脚本
 * 支持：京东 / 拼多多 / 美团 / 饿了么 / 淘宝天猫 / 抖音 / 快手
 *
 * 配置方式（推荐通过本仓库 boxjs.json 在 BoxJs 中可视化填写）：
 *   - ql_url           默认 http://192.168.110.20:5701
 *   - ql_client_id     青龙「系统设置 -> 应用设置」Client ID
 *   - ql_client_secret 青龙「系统设置 -> 应用设置」Client Secret
 */

const DEFAULT_QL_URL = "http://192.168.110.20:5701";
const RECHECK_HOURS = 24;
const LOCK_SEC = 30;

let finished = false;
function finish() {
  if (finished) return;
  finished = true;
  try { $done({}); } catch (e) {}
}
try { if (typeof setTimeout === "function") setTimeout(finish, 4500); } catch (e) {}

function pget(k) { try { return $prefs.valueForKey(k) || ""; } catch (e) { return ""; } }
function pset(k, v) { try { $prefs.setValueForKey(String(v), k); } catch (e) {} }
function nowSec() { return Math.floor(Date.now() / 1000); }

function fp(s) {
  var h = 5381;
  for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(16) + "_" + s.length;
}

function getHeader(hdrs, name) {
  if (!hdrs) return "";
  var low = name.toLowerCase();
  for (var k in hdrs) {
    if (k.toLowerCase() === low) {
      var v = hdrs[k];
      return Array.isArray(v) ? v.join("; ") : String(v || "");
    }
  }
  return "";
}

function pickCookie(cookieStr, names) {
  var out = [];
  for (var i = 0; i < names.length; i++) {
    var re = new RegExp("(?:^|;\\s*)" + names[i] + "=([^;\\s]+)");
    var m = cookieStr.match(re);
    if (m && m[1] && m[1] !== "null" && m[1] !== "undefined" && m[1] !== '""') {
      out.push(names[i] + "=" + m[1]);
    }
  }
  return out;
}

function httpReq(opts) {
  return new Promise(function (resolve, reject) {
    $task.fetch(opts).then(
      function (res) { resolve({ status: res.statusCode || res.status, body: res.body }); },
      function (err) { reject(err); }
    );
  });
}

function extractCredential(url, reqHdrs, respHdrs) {
  var reqCookie = getHeader(reqHdrs, "Cookie");
  var setCookie = getHeader(respHdrs, "Set-Cookie");
  var allCookie = [reqCookie, setCookie].filter(Boolean).join("; ");

  // 1. 京东（忽略含 Max-Age=0 的注销响应）
  if (/\.jd\.com\//i.test(url)) {
    if (setCookie && /pt_key=;\s*|Max-Age=0/i.test(setCookie) && !reqCookie.includes("pt_key=")) {
      return null;
    }
    var km = allCookie.match(/(?:^|;\s*)pt_key=([^;\s]+)/) || url.match(/[?&]pt_key=([^&\s]+)/);
    var pm = allCookie.match(/(?:^|;\s*)pt_pin=([^;\s]+)/) || url.match(/[?&]pt_pin=([^&\s]+)/);
    if (km && pm && km[1].length > 15 && km[1] !== "null") {
      return {
        app: "京东",
        envName: "JD_COOKIE",
        idKey: pm[1],
        value: "pt_key=" + km[1] + ";pt_pin=" + pm[1] + ";",
        remarks: "QX-" + decodeURIComponent(pm[1])
      };
    }
    return null;
  }

  // 2. 拼多多
  if (/yangkeduo\.com\//i.test(url)) {
    var accessToken = getHeader(reqHdrs, "AccessToken") || (allCookie.match(/PDDAccessToken=([^;\s]+)/) || [])[1];
    var uid = (allCookie.match(/pdd_user_id=([^;\s]+)/) || [])[1] || getHeader(reqHdrs, "pdd-user-id") || "pdd";
    if (accessToken && accessToken.length > 15) {
      return {
        app: "拼多多",
        envName: "PDD_COOKIE",
        idKey: uid,
        value: "PDDAccessToken=" + accessToken + ";pdd_user_id=" + uid + ";",
        remarks: "QX-拼多多-" + uid
      };
    }
    return null;
  }

  // 3. 美团
  if (/meituan\.com\//i.test(url)) {
    var token = (allCookie.match(/(?:^|;\s*)token=([^;\s]+)/) || [])[1] || getHeader(reqHdrs, "token");
    var userId = (allCookie.match(/(?:^|;\s*)userId=([^;\s]+)/) || [])[1] || "mt";
    if (token && token.length > 15) {
      return {
        app: "美团",
        envName: "MEITUAN_COOKIE",
        idKey: userId,
        value: "token=" + token + ";userId=" + userId + ";",
        remarks: "QX-美团-" + userId
      };
    }
    return null;
  }

  // 4. 饿了么
  if (/ele\.me\//i.test(url)) {
    var elmParts = pickCookie(allCookie, ["SID", "USERID", "cookie2", "unb", "_tb_token_"]);
    var sid = (allCookie.match(/(?:^|;\s*)SID=([^;\s]+)/) || [])[1];
    var euid = (allCookie.match(/(?:^|;\s*)USERID=([^;\s]+)/) || [])[1] || "elm";
    if (sid && elmParts.length >= 2) {
      return {
        app: "饿了么",
        envName: "ELM_COOKIE",
        idKey: euid,
        value: elmParts.join(";") + ";",
        remarks: "QX-饿了么-" + euid
      };
    }
    return null;
  }

  // 5. 淘宝 / 天猫 (H5 / mtop)
  if (/(taobao|tmall)\.com\//i.test(url)) {
    var tbParts = pickCookie(allCookie, ["cookie2", "_tb_token_", "unb", "munb", "sgcookie"]);
    var c2 = (allCookie.match(/(?:^|;\s*)cookie2=([^;\s]+)/) || [])[1];
    var tuid = (allCookie.match(/(?:^|;\s*)(?:unb|munb)=([^;\s]+)/) || [])[1] || "tb";
    if (c2 && tbParts.length >= 2) {
      return {
        app: "淘宝天猫",
        envName: "TB_COOKIE",
        idKey: tuid,
        value: tbParts.join(";") + ";",
        remarks: "QX-淘宝-" + tuid
      };
    }
    return null;
  }

  // 6. 抖音
  if (/(douyin|iesdouyin)\.com\//i.test(url)) {
    var dyParts = pickCookie(allCookie, ["sessionid", "sessionid_ss", "ttwid", "passport_csrf_token"]);
    var dysid = (allCookie.match(/(?:^|;\s*)sessionid(?:_ss)?=([^;\s]+)/) || [])[1];
    if (dysid && dyParts.length >= 1) {
      return {
        app: "抖音",
        envName: "DY_COOKIE",
        idKey: fp(dysid),
        value: dyParts.join(";") + ";",
        remarks: "QX-抖音-" + fp(dysid).slice(0, 8)
      };
    }
    return null;
  }

  // 7. 快手
  if (/(kuaishou|gifshow)\.com\//i.test(url)) {
    var ksParts = pickCookie(allCookie, ["kuaishou.api_st", "passToken", "userId", "kpn"]);
    var kst = (allCookie.match(/(?:^|;\s*)kuaishou\.api_st=([^;\s]+)/) || [])[1];
    var ksuid = (allCookie.match(/(?:^|;\s*)userId=([^;\s]+)/) || [])[1] || "ks";
    if (kst && ksParts.length >= 1) {
      return {
        app: "快手",
        envName: "KS_COOKIE",
        idKey: ksuid,
        value: ksParts.join(";") + ";",
        remarks: "QX-快手-" + ksuid
      };
    }
    return null;
  }

  return null;
}

async function syncToQinglong(cred) {
  var qlUrl = (pget("ql_url") || DEFAULT_QL_URL).replace(/\/+$/, "");
  var clientId = pget("ql_client_id");
  var clientSecret = pget("ql_client_secret");

  if (!clientId || !clientSecret) {
    var warnKey = "QL_CFG_WARN";
    var now = nowSec();
    if (now - parseInt(pget(warnKey) || "0", 10) > 600) {
      pset(warnKey, now);
      $notify(cred.app + " CK 已捕获，未配置青龙凭证", "请在 BoxJs 填写 ql_client_id / ql_client_secret", "目标面板：" + qlUrl);
    }
    return;
  }

  // 1. 获取青龙 OpenAPI Token（缓存 1 小时）
  var token = pget("ql_token_cache");
  var tokenTs = parseInt(pget("ql_token_ts") || "0", 10);
  if (!token || nowSec() - tokenTs > 3600) {
    var authRes = await httpReq({
      url: qlUrl + "/open/auth/token?client_id=" + encodeURIComponent(clientId) + "&client_secret=" + encodeURIComponent(clientSecret),
      method: "GET"
    });
    var authJson = JSON.parse(authRes.body || "{}");
    if (!authJson.data || !authJson.data.token) {
      throw new Error("青龙鉴权失败: " + (authJson.message || authRes.status));
    }
    token = authJson.data.token;
    pset("ql_token_cache", token);
    pset("ql_token_ts", nowSec());
  }

  var apiHeaders = {
    "Authorization": "Bearer " + token,
    "Content-Type": "application/json"
  };

  // 2. 查询同名环境变量
  var listRes = await httpReq({
    url: qlUrl + "/open/envs?searchValue=" + encodeURIComponent(cred.envName),
    method: "GET",
    headers: apiHeaders
  });
  var listJson = JSON.parse(listRes.body || "{}");
  var envs = listJson.data || [];

  var target = null;
  for (var i = 0; i < envs.length; i++) {
    if (envs[i].name === cred.envName && (envs[i].remarks === cred.remarks || (envs[i].value || "").indexOf(cred.idKey) !== -1)) {
      target = envs[i];
      break;
    }
  }

  if (target) {
    await httpReq({
      url: qlUrl + "/open/envs",
      method: "PUT",
      headers: apiHeaders,
      body: JSON.stringify({ id: target.id, name: cred.envName, value: cred.value, remarks: cred.remarks })
    });
    if (target.status !== 0) {
      await httpReq({
        url: qlUrl + "/open/envs/enable",
        method: "PUT",
        headers: apiHeaders,
        body: JSON.stringify([target.id])
      });
    }
    return "已更新 " + cred.envName;
  } else {
    await httpReq({
      url: qlUrl + "/open/envs",
      method: "POST",
      headers: apiHeaders,
      body: JSON.stringify([{ name: cred.envName, value: cred.value, remarks: cred.remarks }])
    });
    return "已新增 " + cred.envName;
  }
}

(async function main() {
  try {
    var req = (typeof $request !== "undefined" && $request) || {};
    var resp = (typeof $response !== "undefined" && $response) || {};
    var cred = extractCredential(req.url || "", req.headers, resp.headers);
    if (!cred) { finish(); return; }

    var f = fp(cred.value);
    var okKey = "CK_OK_" + cred.envName + "_" + cred.idKey;
    var tsKey = "CK_TS_" + cred.envName + "_" + cred.idKey;
    var lockKey = "CK_LOCK_" + cred.envName + "_" + cred.idKey;
    var now = nowSec();

    var lastFp = pget(okKey);
    var lastTs = parseInt(pget(tsKey) || "0", 10);
    if (lastFp && lastFp === f && (!RECHECK_HOURS || now - lastTs < RECHECK_HOURS * 3600)) {
      finish();
      return;
    }

    var lock = parseInt(pget(lockKey) || "0", 10);
    if (now - lock < LOCK_SEC) { finish(); return; }
    pset(lockKey, now);

    var silent = !!(lastFp && lastFp === f);
    var actionMsg = await syncToQinglong(cred);
    if (actionMsg) {
      pset(okKey, f);
      pset(tsKey, nowSec());
      if (!silent) {
        $notify(cred.app + " CK → 青龙 5701", "✅ " + actionMsg, cred.remarks);
      }
    }
  } catch (e) {
    $notify("多 APP CK 同步异常", String(e && e.message || e).slice(0, 100), "");
  } finally {
    finish();
  }
})();
