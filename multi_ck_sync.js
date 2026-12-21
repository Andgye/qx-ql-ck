/**
 * Quantumult X 多 APP Cookie 精准捕获 & 直传青龙 5701 脚本
 * 支持：京东（主传 5700，异常兜底 5701） / 拼多多 / 美团 / 饿了么 / 淘宝天猫 / 抖音 / 快手（直传 5701）
 *
 * 配置方式（推荐通过本仓库 boxjs.json 在 BoxJs 中可视化填写）：
 *   - ql_jd_url           京东主青龙，默认 http://192.168.110.20:5700
 *   - ql_jd_client_id     5700 青龙 Client ID（留空则自动用 5701）
 *   - ql_jd_client_secret 5700 青龙 Client Secret
 *   - ql_url              其他 APP 青龙，默认 http://192.168.110.20:5701
 *   - ql_client_id        5701 青龙 Client ID
 *   - ql_client_secret    5701 青龙 Client Secret
 */

const DEFAULT_QL_URL = "http://192.168.110.20:5701";
const DEFAULT_JD_QL_URL = "http://192.168.110.20:5700";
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

function pickLastMatch(str, key, minLen) {
  var re = new RegExp("(?:^|;\\s*)" + key + "=([^;,\\s]+)", "g");
  var m, best = "";
  var min = minLen || 1;
  while ((m = re.exec(str)) !== null) {
    if (m[1] && m[1].length >= min && m[1] !== "null" && m[1] !== "undefined" && m[1] !== "deleted") {
      best = m[1];
    }
  }
  return best;
}

function extractCredential(url, reqHdrs, respHdrs) {
  var reqCookie = getHeader(reqHdrs, "Cookie");
  var setCookie = getHeader(respHdrs, "Set-Cookie");
  // 把 Set-Cookie 放前面，且下面优先取有效值，确保新登录下发的 Cookie 不会被旧 reqCookie 遮蔽
  var allCookie = [reqCookie, setCookie].filter(Boolean).join("; ");

  // 1. 京东（忽略含 Max-Age=0 的注销响应；同时提取 pt_key 和 wskey，互不遮蔽）
  if (/\.jd\.com\//i.test(url)) {
    if (setCookie && /pt_key=;\s*|Max-Age=0/i.test(setCookie) && !reqCookie.includes("pt_key=")) {
      return [];
    }
    var creds = [];
    var ptKey = pickLastMatch(allCookie, "pt_key", 16) || (url.match(/[?&]pt_key=([^&;\s]+)/) || [])[1] || "";
    var ptPin = pickLastMatch(allCookie, "pt_pin", 1) || (url.match(/[?&]pt_pin=([^&;\s]+)/) || [])[1] || "";
    var wsKey = pickLastMatch(allCookie, "wskey", 16);
    if (ptKey.length > 15 && ptPin) {
      creds.push({
        app: "京东",
        envName: "JD_COOKIE",
        idKey: ptPin,
        value: "pt_key=" + ptKey + ";pt_pin=" + ptPin + ";",
        remarks: "QX-" + decodeURIComponent(ptPin)
      });
    }
    if (wsKey.length > 15 && ptPin) {
      creds.push({
        app: "京东wskey",
        envName: "JD_WSCK",
        idKey: ptPin,
        value: "pin=" + ptPin + ";wskey=" + wsKey + ";",
        remarks: "QX-" + decodeURIComponent(ptPin)
      });
    }
    return creds;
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

async function pushToTarget(cred, qlUrl, clientId, clientSecret) {
  qlUrl = qlUrl.replace(/\/+$/, "");
  var cacheKey = fp(qlUrl + "_" + clientId);

  // 1. 获取青龙 OpenAPI Token（按实例独立缓存 1 小时）
  var token = pget("ql_token_" + cacheKey);
  var tokenTs = parseInt(pget("ql_tokents_" + cacheKey) || "0", 10);
  if (!token || nowSec() - tokenTs > 3600) {
    var authRes = await httpReq({
      url: qlUrl + "/open/auth/token?client_id=" + encodeURIComponent(clientId) + "&client_secret=" + encodeURIComponent(clientSecret),
      method: "GET"
    });
    if (authRes.status >= 500) {
      throw new Error(qlUrl + " 服务异常 HTTP " + authRes.status);
    }
    var authJson = JSON.parse(authRes.body || "{}");
    if (!authJson.data || !authJson.data.token) {
      throw new Error("青龙鉴权失败: " + (authJson.message || authRes.status));
    }
    token = authJson.data.token;
    pset("ql_token_" + cacheKey, token);
    pset("ql_tokents_" + cacheKey, nowSec());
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
  if (listRes.status >= 500) {
    throw new Error(qlUrl + " 查询失败 HTTP " + listRes.status);
  }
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
    var putRes = await httpReq({
      url: qlUrl + "/open/envs",
      method: "PUT",
      headers: apiHeaders,
      body: JSON.stringify({ id: target.id, name: cred.envName, value: cred.value, remarks: cred.remarks })
    });
    if (putRes.status >= 400) throw new Error("更新失败 HTTP " + putRes.status);
    if (target.status !== 0) {
      await httpReq({
        url: qlUrl + "/open/envs/enable",
        method: "PUT",
        headers: apiHeaders,
        body: JSON.stringify([target.id])
      });
    }
    return { target: qlUrl, msg: "已更新 " + cred.envName };
  } else {
    var postRes = await httpReq({
      url: qlUrl + "/open/envs",
      method: "POST",
      headers: apiHeaders,
      body: JSON.stringify([{ name: cred.envName, value: cred.value, remarks: cred.remarks }])
    });
    if (postRes.status >= 400) throw new Error("新增失败 HTTP " + postRes.status);
    return { target: qlUrl, msg: "已新增 " + cred.envName };
  }
}

async function checkJdAlive(ck) {
  try {
    var r = await httpReq({
      url: "https://me-api.jd.com/user_new/info/GetJDUserInfoUnion",
      method: "GET",
      headers: {
        "Cookie": ck,
        "Referer": "https://home.m.jd.com/myJd/newhome.action",
        "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15"
      }
    });
    var j = JSON.parse(r.body || "{}");
    if (String(j.retcode) === "0") return true;
    if (String(j.retcode) === "1001") return false;
    return null;
  } catch (e) {
    return null;
  }
}

async function syncToQinglong(cred) {
  var qlUrl5701 = (pget("ql_url") || DEFAULT_QL_URL).replace(/\/+$/, "");
  var cid5701 = pget("ql_client_id");
  var csec5701 = pget("ql_client_secret");

  // 京东优先走 5700；未配置 5700 凭证或 5700 异常时，自动兜底到 5701
  if (cred.envName === "JD_COOKIE" || cred.envName === "JD_WSCK") {
    var jdUrl = (pget("ql_jd_url") || DEFAULT_JD_QL_URL).replace(/\/+$/, "");
    var jdCid = pget("ql_jd_client_id");
    var jdCsec = pget("ql_jd_client_secret");
    if (jdCid && jdCsec) {
      try {
        var r5700 = await pushToTarget(cred, jdUrl, jdCid, jdCsec);
        return { portLabel: "5700", isFallback: false, msg: r5700.msg };
      } catch (err5700) {
        if (cid5701 && csec5701) {
          var rFallback = await pushToTarget(cred, qlUrl5701, cid5701, csec5701);
          return { portLabel: "5701(5700异常兜底)", isFallback: true, msg: rFallback.msg + " | 5700原因: " + String(err5700.message || err5700).slice(0, 40) };
        }
        throw err5700;
      }
    }
  }

  if (!cid5701 || !csec5701) {
    var warnKey = "QL_CFG_WARN";
    var now = nowSec();
    if (now - parseInt(pget(warnKey) || "0", 10) > 600) {
      pset(warnKey, now);
      $notify(cred.app + " CK 已捕获，未配置青龙凭证", "请在 BoxJs 填写对应青龙 Client ID / Secret", "目标面板：" + (cred.envName === "JD_COOKIE" || cred.envName === "JD_WSCK" ? DEFAULT_JD_QL_URL : qlUrl5701));
    }
    return null;
  }

  var r5701 = await pushToTarget(cred, qlUrl5701, cid5701, csec5701);
  return { portLabel: "5701", isFallback: (cred.envName === "JD_COOKIE" || cred.envName === "JD_WSCK"), msg: r5701.msg };
}

(async function main() {
  try {
    var req = (typeof $request !== "undefined" && $request) || {};
    var resp = (typeof $response !== "undefined" && $response) || {};
    var extracted = extractCredential(req.url || "", req.headers, resp.headers);
    var list = Array.isArray(extracted) ? extracted : (extracted ? [extracted] : []);
    if (!list.length) { finish(); return; }

    var has5700Cfg = !!(pget("ql_jd_client_id") && pget("ql_jd_client_secret"));
    var now = nowSec();

    for (var i = 0; i < list.length; i++) {
      var cred = list[i];
      var f = fp(cred.value);
      var isJd = (cred.envName === "JD_COOKIE" || cred.envName === "JD_WSCK");
      var targetTag = (isJd && has5700Cfg) ? "5700" : "5701";

      var okKey = "CK_OK_" + targetTag + "_" + cred.envName + "_" + cred.idKey;
      var tsKey = "CK_TS_" + targetTag + "_" + cred.envName + "_" + cred.idKey;
      var lockKey = "CK_LOCK_" + targetTag + "_" + cred.envName + "_" + cred.idKey + "_" + f;

      var lastFp = pget(okKey);
      var lastTs = parseInt(pget(tsKey) || "0", 10);
      if (lastFp && lastFp === f && (!RECHECK_HOURS || now - lastTs < RECHECK_HOURS * 3600)) {
        continue;
      }

      var lock = parseInt(pget(lockKey) || "0", 10);
      if (now - lock < LOCK_SEC) { continue; }
      pset(lockKey, now);

      var aliveTag = "";
      if (cred.envName === "JD_COOKIE") {
        if (cred.value.indexOf("pt_key=app_open") !== -1) {
          var appOpenKey = "JD_APPOPEN_" + cred.idKey;
          if (now - parseInt(pget(appOpenKey) || "0", 10) > 60) {
            pset(appOpenKey, now);
            $notify("京东临时 CK 已拦截（未上传）", cred.remarks, "app_open 临时凭证不可用，请用网页登录获取标准 CK");
          }
          continue;
        }
        var alive = await checkJdAlive(cred.value);
        if (alive === false) {
          var badKey = "JD_BAD_" + cred.idKey;
          if (now - parseInt(pget(badKey) || "0", 10) > 60) {
            pset(badKey, now);
            $notify("京东失效 CK 已拦截（1001 未上传）", cred.remarks, "请退出重登以获取有效 pt_key");
          }
          continue;
        }
        if (alive === true) aliveTag = "（已验活有效）";
      }

      var silent = !!(lastFp && lastFp === f);
      var res = await syncToQinglong(cred);
      if (res && res.msg) {
        if (!res.isFallback || !has5700Cfg) {
          pset(okKey, f);
          pset(tsKey, nowSec());
        }
        if (!silent) {
          $notify(cred.app + " CK → 青龙 " + res.portLabel, "✅ " + res.msg + aliveTag, cred.remarks);
        }
      }
    }
  } catch (e) {
    $notify("多 APP CK 同步异常", String(e && e.message || e).slice(0, 100), "");
  } finally {
    finish();
  }
})();
