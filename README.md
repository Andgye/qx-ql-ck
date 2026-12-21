# qx-ql-ck

Quantumult X 多 APP Cookie 精准捕获 & 直传青龙面板（5701）。

## 订阅地址

- **QX 重写订阅**：
  ```text
  https://raw.githubusercontent.com/Andgye/qx-ql-ck/main/qx_ql_ck.conf
  ```
- **BoxJs 订阅**：
  ```text
  https://raw.githubusercontent.com/Andgye/qx-ql-ck/main/boxjs.json
  ```

## 支持平台与青龙变量名

| 平台 | 青龙变量名 | 说明 |
| :--- | :--- | :--- |
| 京东 | `JD_COOKIE` | 收敛到 `api.m.jd.com`、`me-api/wq.jd.com`、`plogin.m.jd.com`，过滤无效及注销响应 |
| 拼多多 | `PDD_COOKIE` | 捕获 `PDDAccessToken` 与 `pdd_user_id` |
| 美团 | `MEITUAN_COOKIE` | 捕获 `token` 与 `userId` |
| 饿了么 | `ELM_COOKIE` | 捕获 `SID`、`USERID`、`cookie2` 等 |
| 淘宝 / 天猫 | `TB_COOKIE` | 捕获 H5/mtop `cookie2`、`_tb_token_`、`unb`/`munb` |
| 抖音 | `DY_COOKIE` | 捕获 Web/H5 `sessionid` / `sessionid_ss` / `ttwid` |
| 快手 | `KS_COOKIE` | 捕获 `kuaishou.api_st`、`passToken`、`userId` |

## 使用步骤

1. 在青龙 `5701` 面板「系统设置 → 应用设置」创建一个应用，获取 `Client ID` 和 `Client Secret`。
2. 在 BoxJs 中导入本仓库 `boxjs.json` 订阅，填入：
   - `ql_url`：`http://192.168.110.20:5701`
   - `ql_client_id`：你的 Client ID
   - `ql_client_secret`：你的 Client Secret
3. 在 Quantumult X → 重写 → 引用中添加 `qx_ql_ck.conf` 订阅并开启，确认 MitM 与证书已开启信任。
4. 打开对应 App / 活动页即可自动捕获并同步到青龙 `5701`。
