# HCC PySR Risk Explorer — Alpha

免疫チェックポイント阻害薬治療後のHCC予後研究用の静的Webアプリです。
添付されたモデルの式・係数・較正値・群分類をそのまま使用しています。
このパッケージの動作確認は、モデルの臨床的妥当性や元の学習実装との一致を検証するものではありません。

## 公開範囲を選ぶ

このパッケージは検索除外を指定した通常の公開サイトです。認証機能はありません。

- `noindex, nofollow`を指定しています。対応する検索エンジンに検索掲載の除外を求めるもので、アクセス制限ではありません。
- URLが転送・発見されれば誰でも利用できます。サイトのJavaScriptに含まれる式・係数・集計値も取得できます。
- 公開リポジトリでは、GitHubのプロフィールや検索からソースを発見できます。推測しにくい名前でも非公開にはなりません。
- 個人アカウントのGitHub Freeでは公開リポジトリが必要です。GitHub Proでは非公開リポジトリから公開できますが、サイトは公開されます。
- 特定の研究者だけに閲覧を限定する必要がある場合は、このままPagesで公開せず、認証付きの配信方法を選んでください。
- 入力値はアプリのメモリ内だけで処理し、送信・永続保存しません。GitHub Pages自体はアクセス元IPを記録します。

## GitHub Pagesへの配置（rik-yosh）

1. GitHubでrik-yoshとしてログインし、新しい専用リポジトリを作成します。既存の別研究用リポジトリは使用しません。
2. GitHub ProならPrivateを選択できます。FreeでPublicを選ぶ場合は、ソースも一般公開される点を確認してください。
3. ZIPを展開し、`hcc-alpha`の中身（`docs`フォルダ、`package.json`、テスト、README）をリポジトリ直下へ配置します。ZIPそのものをアップロードしてもアプリにはなりません。
4. `main`へコミットします。
5. Settings → Pages → Build and deploymentで、Sourceを`Deploy from a branch`、Branchを`main`、Folderを`/docs`にしてSaveを押します。
6. 公開処理が完了したら、Pages設定画面に表示されるURLを開きます。形式は`https://rik-yosh.github.io/<リポジトリ名>/`です。
7. 動作確認後、共有したい相手にURLを伝えます。検索除外は閲覧制限ではありません。

このフォルダの作成だけではGitHubにアップロード・公開されません。

## ローカル確認

このREADMEがあるディレクトリで実行します。

```bash
python3 -m http.server 8765 --bind 127.0.0.1 --directory docs
```

ブラウザで `http://localhost:8765` を開きます。HTMLを直接ダブルクリックする方式では、JavaScriptモジュールが動作しない場合があります。

```bash
npm test
```

## 添付版からの変更

- 公開対象を`docs/`へ集約し、テストや手順書をPagesの配信対象から分離。
- 検索除外、Referrer送信抑制、アルファ版表示を追加。
- 空欄や不正値を0として計算せず、結果を消去して入力確認を表示。
- ALBI以外の負数入力と計算オーバーフローを拒否。
- モデルの数式、係数、リスク群判定、正常な入力での出力は変更なし。

## 公式資料

- GitHub Pagesの公開範囲・設定: https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site
- 対応プラン・アクセス記録: https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages
- Googleのnoindex仕様: https://developers.google.com/search/docs/crawling-indexing/block-indexing
