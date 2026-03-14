# LINE ミニアプリ アプリ内課金 実装ガイド

> 参考: [LINEミニアプリにアプリ内課金を組み込む](https://developers.line.biz/ja/docs/line-mini-app/in-app-purchase/implement-in-app-purchase/)

## 事前準備

実装を始める前に、以下を確認する。

- [ ] 認証済み or 開発用チャネル設定の LINE ミニアプリ
- [ ] 「アプリ内課金機能の利用申請」が承認済み
- [ ] LINE ミニアプリサーバーの構築（本プロジェクトでは Next.js API Routes を使用）
- [ ] Webhook 受信エンドポイントの準備

## 全体フロー

```
┌─────────────┐     ┌─────────────┐     ┌─────────────┐
│  フロント     │     │  サーバー     │     │  LINE        │
│  (LIFF)      │     │  (Next.js)   │     │  Platform    │
└──────┬──────┘     └──────┬──────┘     └──────┬──────┘
       │                    │                    │
       │ 1. 環境確認         │                    │
       │ (liff.isApiAvailable)                   │
       │                    │                    │
       │ 2. アイテム情報取得   │                    │
       │ (getPlatformProducts)                   │
       │                    │                    │
       │ 3. ユーザー同意取得   │                    │
       │ (requestConsentAgreement)               │
       │                    │                    │
       │ 4. 購入予約 ────────>│ Reserve ──────────>│
       │    <────────────────│ <── orderId ───────│
       │                    │                    │
       │ 5. 決済開始         │                    │
       │ (createPayment)    │                    │
       │                    │                    │
       │                    │ 6. Webhook ────────>│
       │                    │ (購入完了通知)        │
       │                    │ → アイテム付与        │
       └────────────────────┴────────────────────┘
```

## 実装手順

### Step 1: 環境確認

アプリ内課金 API が利用可能かチェックする。外部ブラウザや非対応バージョンの LINE アプリでは購入導線を表示しない。

```typescript
const isIapAvailable = liff.isApiAvailable("iap");

if (!isIapAvailable) {
  // 購入ボタンを非表示にする等の制御
}
```

### Step 2: アイテム情報取得

プラットフォーム（App Store / Google Play）から価格情報を取得する。ユーザーのリージョンに合わせてローカライズされた価格が返される。

```typescript
const productIds = ["iap_ln_002", "iap_ln_003"];
const products = await liff.iap.getPlatformProducts({ productIds });
```

レスポンス例:

```json
{
  "iap_ln_002": {
    "currency": "JPY",
    "price": 100,
    "productName": "LINE Purchase 100"
  }
}
```

> **注意**: 表示価格は必ずこの API から取得した値を使うこと。ハードコードしない。

### Step 3: ユーザー同意取得

LINE 内課金利用規約への同意を取得する。

```typescript
await liff.iap.requestConsentAgreement();
```

- ユーザーごとに一度だけ完了すればよい
- LINE 内課金利用規約が更新された場合、再同意が必要になることがある

### Step 4: 購入処理の予約（サーバーサイド）

購入予約は **サーバーサイド** で行う。フロントからサーバーに必要な情報を送り、サーバーが LINE Platform に予約リクエストを送る。

#### フロント側: サーバーへリクエスト

```typescript
const accessToken = liff.getAccessToken();
const clientOs = liff.getOS(); // "ios" | "android" | "web"

const response = await fetch("/api/iap/reserve", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    accessToken,
    clientOs,
    productId: "iap_ln_002",
  }),
});

const { orderId } = await response.json();
```

#### サーバー側: LINE Platform に予約リクエスト

```typescript
// app/api/iap/reserve/route.ts
import { NextRequest, NextResponse } from "next/server";

export async function POST(request: NextRequest) {
  const { accessToken, clientOs, productId } = await request.json();

  // クライアントIPの取得
  const clientIp =
    request.headers.get("x-forwarded-for")?.split(",")[0] ||
    request.headers.get("x-real-ip") ||
    "unknown";

  const response = await fetch(
    "https://api.line.me/mini-app/iap/v1/reserve",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        productId,
        clientIp,
        clientOs,
        // shopProductName: アイテム名（購入履歴に表示される）
      }),
    }
  );

  const data = await response.json();
  const requestId = response.headers.get("x-line-request-id");

  // orderId と x-line-request-id をログに記録（必須）
  console.log(`[IAP Reserve] orderId: ${data.orderId}, requestId: ${requestId}`);

  return NextResponse.json({ orderId: data.orderId });
}
```

> **重要**: `orderId` と `x-line-request-id` は必ずログに記録すること。調査・問い合わせ対応に必要。

### Step 5: アプリストア決済開始

予約で取得した `orderId` を使って決済を開始する。

```typescript
try {
  await liff.iap.createPayment({
    productId: "iap_ln_002",
    orderId,
  });
} catch (e) {
  console.error({
    code: e.code,
    message: e.message,
  });
  // エラーハンドリング（ユーザーへの通知等）
}
```

> **重要**: `createPayment` の成功 = 購入完了ではない。購入完了の判断は必ず Webhook ベースで行うこと。

### Step 6: Webhook で購入完了を処理（サーバーサイド）

LINE Platform から購入完了通知を受け取り、ユーザーにアイテムを付与する。

```typescript
// app/api/iap/webhook/route.ts
import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";

const CHANNEL_SECRET = process.env.LINE_CHANNEL_SECRET!;

function verifySignature(body: string, signature: string): boolean {
  const hash = crypto
    .createHmac("sha256", CHANNEL_SECRET)
    .update(body)
    .digest("base64");
  return hash === signature;
}

export async function POST(request: NextRequest) {
  const body = await request.text();
  const signature = request.headers.get("x-line-signature") || "";

  // 署名検証（偽装リクエスト防止、必須）
  if (!verifySignature(body, signature)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  const event = JSON.parse(body);
  const { orderId } = event;

  // 重複防止: orderId で既に処理済みか確認
  // → 1つの購入に対してアイテム付与は1回のみ
  const alreadyProcessed = await checkIfProcessed(orderId);
  if (alreadyProcessed) {
    return NextResponse.json({ ok: true }); // 200を返して再送を止める
  }

  // アイテム付与処理
  await grantItemToUser(event);

  // 処理済みとして記録
  await markAsProcessed(orderId);

  // 正常時は200番台を返す（それ以外だとLINEが再送する）
  return NextResponse.json({ ok: true });
}
```

#### Webhook の注意点

| 項目 | 内容 |
|------|------|
| 署名検証 | `x-line-signature` ヘッダーで必ず検証する |
| レスポンス | 正常時は 200 番台を返す。それ以外は 30 分以内に複数回再送される |
| 重複処理防止 | 同一イベントが複数回通知される可能性がある。`orderId` で冪等性を担保する |
| 購入完了判断 | **必ず Webhook ベース**で行う。フロント側の `createPayment` の成功で判断しない |

## テスト

### テスターの権限設定

1. LINE Developers コンソールで、LINE ミニアプリチャネルに **Admin** または **Tester** 権限を付与
2. テスト決済機能に **テスター権限** を付与

### テスト手順

1. LINE Developers コンソールでテスター登録
2. テスターに LIFF URL を共有
3. テスターが決済を実行

> テスト決済では実際の金銭決済は発生しない。フロー全体の検証が可能。

## 運用メモ

### ユーザーへの通知

購入完了時、「LINEアプリ内課金お知らせ」LINE 公式アカウントから自動メッセージが送信される。開発者側での対応は不要。

### 購入履歴

- ユーザーは LINE 設定の「アプリ内課金」から確認可能
- 最大 1 年間の履歴が表示される
- 表示される情報:
  - アイテム名（購入予約時の `shopProductName`）
  - サービス名（日本語: 「LINEミニアプリ <事業主名>」）
  - 決済先ストア情報（App Store / Google Play）
  - 決済時刻・通貨・価格
