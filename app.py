from fastapi import FastAPI, Request, HTTPException
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from fastapi.responses import HTMLResponse
from pydantic import BaseModel
from typing import List, Optional
import arxiv
import requests
import json
import re
import datetime
import pytz
import traceback
import os
from dotenv import load_dotenv
import uvicorn

# .envファイルの読み込み
load_dotenv()

# --- DeepL APIの設定 ---
DEEPL_API_KEY = os.getenv('DEEPL_API_KEY')
DEEPL_API_URL = os.getenv('DEEPL_API_URL')
OBSIDIAN_PAPERS_PATH = os.getenv('OBSIDIAN_PAPERS_PATH')
# ----------------------

# タグ履歴ファイルのパス
TAG_HISTORY_FILE = "tag_history.json"

def load_tag_history():
    """タグ履歴をJSONファイルから読み込む"""
    try:
        if os.path.exists(TAG_HISTORY_FILE):
            with open(TAG_HISTORY_FILE, 'r', encoding='utf-8') as f:
                return json.load(f)
        return []
    except Exception as e:
        print(f"タグ履歴の読み込みエラー: {e}")
        return []

def save_tag_history(tags):
    """タグ履歴をJSONファイルに保存する"""
    try:
        existing_tags = set(load_tag_history())
        
        # 新しいタグを既存のタグセットに追加
        for tag in tags:
            tag = tag.strip()
            if tag and tag not in existing_tags:
                existing_tags.add(tag)
        
        # リストに変換してソート
        updated_tags = sorted(list(existing_tags))
        
        with open(TAG_HISTORY_FILE, 'w', encoding='utf-8') as f:
            json.dump(updated_tags, f, ensure_ascii=False, indent=2)
        
        return updated_tags
    except Exception as e:
        print(f"タグ履歴の保存エラー: {e}")
        return []

# アプリケーション起動時に環境変数をチェック


app = FastAPI(title="arXiv2Obsidian", description="arXiv論文をObsidian用のMarkdownに変換するWebアプリケーション")

# 静的ファイルとテンプレートの設定
app.mount("/static", StaticFiles(directory="static"), name="static")
templates = Jinja2Templates(directory="templates")

# リクエストモデル
class ArxivRequest(BaseModel):
    arxiv_id: str
    tags: Optional[List[str]] = []
    conference: Optional[str] = None
    url: Optional[str] = None
    memo: Optional[str] = None
    image: Optional[str] = None
    preview: bool = False

def default_converter(o):
    if isinstance(o, datetime.date):
        return o.isoformat()
    raise TypeError(f'Object of type {o.__class__.__name__} is not JSON serializable')

def translate_text(text, source_lang="EN", target_lang="JA"):
    if not DEEPL_API_KEY:
        return text
    
    params = {
        "auth_key": DEEPL_API_KEY,
        "text": text,
        "source_lang": source_lang,
        "target_lang": target_lang
    }
    response = requests.post(DEEPL_API_URL, data=params)
    if response.status_code == 200:
        return response.json()["translations"][0]["text"]
    else:
        print(f"翻訳エラー: {response.status_code}, {response.text}")
        return None

@app.get("/", response_class=HTMLResponse)
async def read_root(request: Request):
    """メインページを表示"""
    return templates.TemplateResponse("index.html", {"request": request})

@app.post('/api/arxiv2md')
async def arxiv_to_markdown(request: ArxivRequest):
    try:
        if not OBSIDIAN_PAPERS_PATH and not request.preview:
            raise HTTPException(status_code=500, detail='環境変数 OBSIDIAN_PAPERS_PATH が設定されていません。')

        arxiv_id = request.arxiv_id
        user_tags = request.tags
        conference = request.conference
        url = request.url
        memo = request.memo
        preview_mode = request.preview

        # ArXivから論文情報を取得
        try:
            client = arxiv.Client()
            search = arxiv.Search(id_list=[arxiv_id])
            paper = next(client.results(search))
            summary = re.sub(r'\n', ' ', paper.summary)
            title = paper.title
            authors = [author.name for author in paper.authors]
            tags = user_tags if user_tags is not None else []
        except StopIteration:
            raise HTTPException(status_code=404, detail=f'論文ID "{arxiv_id}" が見つかりませんでした。')
        
        data_dict = {
            "Title": title,
            "First_Author": authors[0] if authors else None,
            "Authors": authors[1:100] + ([f"et al. (他{len(authors)-100}名)"] if len(authors) > 100 else []),
            "Year": paper.published.year,
            "arXiv URL": paper.links[0].href,
            "tags": user_tags if user_tags is not None else [],
            "conference": conference if conference else None,
            "URL": url if url else None,
            "Memo": memo if memo else None,
            "Image": None,
            "Status": False,
            "作成日": datetime.date.today()
        }
        paper_id = paper.get_short_id()
        
        # summaryの翻訳
        ja_summary = translate_text(summary, source_lang='EN', target_lang='JA') or '翻訳に失敗しました。'

        json_string = json.dumps(data_dict, indent=2, default=default_converter)
        markdown_content = f"""---\n{json_string}\n---\n\n[[{paper_id}.pdf]]\n> [!abstract]\n> {summary}\n> ***\n> {ja_summary}\n"""
        
        if not preview_mode:
            # タグ履歴を保存
            if user_tags:
                save_tag_history(user_tags)
                    
            # ファイルの保存
            sanitized_title = title.replace("/", "／")
            base_path = os.path.expanduser(OBSIDIAN_PAPERS_PATH)
            save_path = os.path.join(base_path, "papers_memo", f"{sanitized_title}.md")
            pdf_dir_path = os.path.join(base_path, "papers_pdf")

            # ファイルが存在するかチェック
            if os.path.exists(save_path):
                raise HTTPException(status_code=400, detail=f'ファイルは既に存在します: {os.path.basename(save_path)}')

            os.makedirs(os.path.dirname(save_path), exist_ok=True)
            with open(save_path, "w", encoding="utf-8") as f:
                f.write(markdown_content)
            paper.download_pdf(dirpath=pdf_dir_path, filename=f"{paper_id}.pdf")
            return {'status': 'success', 'message': f'Markdownファイルを保存しました: {os.path.basename(save_path)}', 'markdown': markdown_content}
        else:
            return {'status': 'success', 'message': 'プレビュー用Markdownを生成しました。', 'markdown': markdown_content}
    except HTTPException:
        raise
    except Exception as e:
        error_trace = traceback.format_exc()
        print("--- AN UNEXPECTED ERROR OCCURRED ---")
        print(error_trace)
        print("------------------------------------")
        raise HTTPException(status_code=500, detail=f'サーバー内部で予期せぬエラーが発生しました: {str(e)}')

@app.get("/api/check_env")
async def check_env():
    """環境変数の設定状況を確認"""
    is_set = bool(OBSIDIAN_PAPERS_PATH)
    message = "環境変数が設定されています。" if is_set else "環境変数 OBSIDIAN_PAPERS_PATH が設定されていません。"
    return {
        "is_set": is_set,
        "message": message
    }

@app.get("/api/tag_history")
async def get_tag_history():
    """タグ履歴を取得"""
    try:
        tags = load_tag_history()
        return {"status": "success", "tags": tags}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"タグ履歴の取得に失敗しました: {str(e)}")

if __name__ == '__main__':
    if not OBSIDIAN_PAPERS_PATH:
        print("\033[91m[警告] 環境変数 'OBSIDIAN_PAPERS_PATH' が設定されていません。サーバーを起動しません。\033[0m")
    else:
        uvicorn.run("app:app", host='0.0.0.0', port=8000, reload=True)
