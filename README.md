# arXiv2obsidian

arXiv2Obsidianは、arXivから論文情報を取得し、Obsidian用のMarkdownファイルに変換・保存するWebアプリケーションです。

## 主な機能
- arXiv IDから論文情報を自動取得
- DeepL APIによる要約の日本語自動翻訳（APIキー設定時）
- タグ履歴による自動補完
- リアルタイムプレビュー
- PDF自動ダウンロード
- ObsidianのFrontmatter形式で保存
- カンファレンス、URL、メモなどの追加情報管理

## セットアップ手順
1. Python 3.8以上をインストール
2. 必要なパッケージをインストール
   ```
   uv sync
   ```
3. .envファイルを作成し環境変数を設定
   - `OBSIDIAN_PAPERS_PATH` : Obsidianのvault内の論文管理ディレクトリのパス
   - `DEEPL_API_KEY` と `DEEPL_API_URL` : DeepL翻訳API（任意）
   ```
   DEEPL_API_KEY = 'YOUR_DEEPL_API_KEY'
   DEEPL_API_URL = 'YOUR_DEEPL_API_URL'
   OBSIDIAN_PAPERS_PATH = 'YOUR_OBSIDIAN_PAPERS_PATH'
   ```
4. タグ補完用の`tag_history.json`を作成
5. サーバーを起動
   ```
   uv run python app.py
   ```
   または，
   ```
   uvicorn app:app --reload
   ```

## 使い方
1. arXiv IDを入力（例: 1234.56789）
2. 必要に応じてタグ、カンファレンス、URL、メモを入力
3. プレビューで内容を確認
4. 「Save to Obsidian」ボタンでMarkdownファイルとPDFを保存

### 入力フィールドの説明
- **arXiv ID**: 必須。論文のarXiv ID（例: 2301.12345）
- **Tags**: 任意。カンマ区切りで複数のタグを設定。過去のタグ履歴から自動補完
- **Conference**: 任意。論文が発表されたカンファレンス名
- **URL**: 任意。カンファレンスやプロジェクトページなど
- **Memo**: 任意。論文に関するメモや備考

## フォルダ構成
- `papers_memo/` : Markdownファイル保存先（自動作成）
- `papers_pdf/` : PDFファイル保存先（自動作成）

## 保存される情報
保存されるMarkdownファイルには以下の情報がFrontmatter形式で含まれます：（例）
```json
{
  "Title": "論文タイトル",
  "First_Author": "筆頭著者名",
  "Authors": ["その他の著者名"],
  "Year": 2023,
  "arXiv URL": "https://arxiv.org/abs/1234.56789",
  "tags": ["machine-learning", "nlp"],
  "conference": "ICML 2023",
  "URL": "https://example.com",
  "Memo": "重要な論文",
  "Image": null,
  "Status": false,
  "作成日": "2025-01-01"
}
```

## 注意事項
- `OBSIDIAN_PAPERS_PATH`が未設定の場合、ファイル保存はできません
- DeepL APIキーが未設定の場合、翻訳機能は無効になります
- 同名ファイルが既に存在する場合、上書き保存されません
- インターネット接続が必要です（arXiv API、DeepL API利用のため）

## 技術スタック
- **バックエンド**: FastAPI (Python)
- **API**: arXiv API、DeepL API
- **フロントエンド**: HTML/CSS/JavaScript (Vanilla)
- **テンプレートエンジン**: Jinja2
- **パッケージ管理**: uv
- **その他**: Material Icons、Marked.js (Markdownレンダリング)
