// アプリケーションの状態管理
class App {
    constructor() {
        this.isLoading = false;
        this.isEnvPathSet = true;
        this.previewCache = new Map();
        this.debounceTimer = null;
        this.tagHistory = [];
        this.selectedSuggestionIndex = -1;
        
        this.initializeElements();
        this.bindEvents();
        this.checkEnvironmentVariable();
        this.loadTagHistory();
        
        // Marked.jsの設定
        marked.setOptions({
            breaks: true,
            gfm: true
        });
    }

    initializeElements() {
        // DOM要素の参照を取得
        this.elements = {
            arxivId: document.getElementById('arxiv-id'),
            tags: document.getElementById('tags'),
            conference: document.getElementById('conference'),
            url: document.getElementById('url'),
            memo: document.getElementById('memo'),
            saveButton: document.getElementById('save-button'),
            saveButtonText: document.getElementById('save-button-text'),
            statusMessage: document.getElementById('status-message'),
            previewPlaceholder: document.getElementById('preview-placeholder'),
            previewContent: document.getElementById('preview-content'),
            frontmatterPreview: document.getElementById('frontmatter-preview'),
            markdownPreview: document.getElementById('markdown-preview'),
            envWarning: document.getElementById('env-warning'),
            envWarningMessage: document.getElementById('env-warning-message'),
            tagSuggestions: document.getElementById('tag-suggestions')
        };

        // 欠けている要素をコンソールに出す（デバッグ用）
        Object.entries(this.elements).forEach(([key, el]) => {
            if (!el) console.warn(`Missing DOM element: ${key}`);
        });
    }

    bindEvents() {
        // フォーム入力のイベントリスナー
        const inputElements = [
            this.elements.arxivId,
            this.elements.tags,
            this.elements.conference,
            this.elements.url,
            this.elements.memo
        ];

        inputElements.forEach(element => {
            element.addEventListener('input', () => {
                this.debouncedPreview();
                this.updateSaveButtonState();
            });
        });

        // 保存ボタンのイベントリスナー
        this.elements.saveButton.addEventListener('click', () => {
            this.savePaper();
        });

        // タグ入力フィールドの自動補完機能
        this.setupTagAutocomplete();
    }

    setupTagAutocomplete() {
        const tagsInput = this.elements.tags;
        const suggestionsDiv = this.elements.tagSuggestions;

        // タグ入力時の自動補完
        tagsInput.addEventListener('input', (e) => {
            this.handleTagInput(e);
        });

        // キーボードナビゲーション
        tagsInput.addEventListener('keydown', (e) => {
            this.handleTagKeydown(e);
        });

        // フォーカスが外れた時に候補を非表示
        tagsInput.addEventListener('blur', () => {
            setTimeout(() => {
                this.hideSuggestions();
            }, 150);
        });

        // 候補をクリックした時の処理
        suggestionsDiv.addEventListener('click', (e) => {
            if (e.target.classList.contains('tag-suggestion-item')) {
                this.selectSuggestion(e.target.textContent);
            }
        });
    }

    debouncedPreview() {
        // デバウンス処理でAPI呼び出しを制限
        clearTimeout(this.debounceTimer);
        this.debounceTimer = setTimeout(() => {
            this.previewPaper();
        }, 500);
    }

    updateSaveButtonState() {
        // arXiv IDが入力されており、環境変数が設定されており、ローディング中でない場合のみボタンを有効化
        const arxivId = this.elements.arxivId.value.trim();
        const canSave = arxivId && this.isEnvPathSet && !this.isLoading;
        
        this.elements.saveButton.disabled = !canSave;
        
        if (!canSave) {
            this.elements.saveButton.style.background = '#bdc3c7';
            this.elements.saveButton.style.cursor = 'not-allowed';
        } else {
            this.elements.saveButton.style.background = '';
            this.elements.saveButton.style.cursor = 'pointer';
        }
    }

    async checkEnvironmentVariable() {
        try {
            const response = await fetch('/api/check_env');
            const data = await response.json();
            
            this.isEnvPathSet = data.is_set || false;
            
            if (!this.isEnvPathSet) {
                this.elements.envWarning.style.display = 'block';
                this.elements.envWarningMessage.textContent = data.message || '環境変数 OBSIDIAN_PAPERS_PATH が設定されていません。';
            }
            
            // ボタンの状態を更新
            this.updateSaveButtonState();
        } catch (error) {
            console.error('環境変数確認エラー:', error);
            this.showStatus('環境変数の状態を確認できませんでした。', 'error');
        }
    }

    async previewPaper() {
        const arxivId = this.elements.arxivId.value.trim();
        
        if (!arxivId) {
            this.hidePreview();
            return;
        }

        // キャッシュチェック
        const cacheKey = this.generateCacheKey();
        if (this.previewCache.has(cacheKey)) {
            this.displayPreview(this.previewCache.get(cacheKey));
            return;
        }

        try {
            this.showLoadingPreview();
            
            const requestData = this.getFormData();
            requestData.preview = true;

            const response = await fetch('/api/arxiv2md', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(requestData)
            });

            const data = await response.json();

            if (response.ok && data.status === 'success') {
                this.previewCache.set(cacheKey, data.markdown);
                this.displayPreview(data.markdown);
            } else {
                this.hidePreview();
            }
        } catch (error) {
            console.error('プレビューエラー:', error);
            this.hidePreview();
        }
    }

    async savePaper() {
        const arxivId = this.elements.arxivId.value.trim();
        
        if (!arxivId) {
            this.showStatus('arXiv IDを入力してください。', 'error');
            return;
        }

        if (!this.isEnvPathSet) {
            this.showStatus('環境変数が設定されていないため、保存できません。', 'error');
            return;
        }

        this.setLoading(true);
        this.showStatus('処理中...', 'info');

        try {
            const requestData = this.getFormData();
            requestData.preview = false;

            const response = await fetch('/api/arxiv2md', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(requestData)
            });

            const data = await response.json();

            if (response.ok && data.status === 'success') {
                this.showStatus(data.message || '保存しました。', 'success');
                // 保存成功時にプレビューも更新
                if (data.markdown) {
                    const cacheKey = this.generateCacheKey();
                    this.previewCache.set(cacheKey, data.markdown);
                    this.displayPreview(data.markdown);
                }
                // タグ履歴を再読み込み
                this.loadTagHistory();
            } else {
                let errorMessage = data.detail || data.message || '不明なエラーです。';
                this.showStatus(`エラー: ${errorMessage}`, 'error');
            }
        } catch (error) {
            console.error('保存エラー:', error);
            this.showStatus(`通信エラーが発生しました: ${error.message}`, 'error');
        } finally {
            this.setLoading(false);
        }
    }

    getFormData() {
        const tags = this.elements.tags.value
            .split(',')
            .map(tag => tag.trim())
            .filter(tag => tag.length > 0);

        return {
            arxiv_id: this.elements.arxivId.value.trim(),
            tags: tags,
            conference: this.elements.conference.value.trim() || null,
            url: this.elements.url.value.trim() || null,
            memo: this.elements.memo.value.trim() || null,
            image: null
        };
    }

    generateCacheKey() {
        const data = this.getFormData();
        return JSON.stringify(data);
    }

    displayPreview(markdownContent) {
        if (!markdownContent) {
            this.hidePreview();
            return;
        }

        // Frontmatterを抽出
        const frontmatter = this.extractFrontmatter(markdownContent);
        const markdownBody = this.removeFrontmatter(markdownContent);

        // Frontmatterのプレビューを表示
        if (frontmatter) {
            this.displayFrontmatter(frontmatter);
        }

        // Markdownのプレビューを表示
        this.elements.markdownPreview.innerHTML = marked.parse(markdownBody);

        // プレビューを表示
        this.elements.previewPlaceholder.style.display = 'none';
        this.elements.previewContent.style.display = 'block';
    }

    displayFrontmatter(frontmatter) {
        const propertyIcons = {
            'Title': 'title',
            'First_Author': 'person',
            'Authors': 'people',
            'Year': 'calendar_today',
            'arXiv URL': 'link',
            'tags': 'local_offer',
            'conference': 'book',
            'URL': 'public',
            'Memo': 'note',
            'Image': 'image',
            'Status': 'check_box_outline_blank',
            '作成日': 'date_range'
        };

        let html = '';
        
        Object.entries(frontmatter).forEach(([key, value]) => {
            let displayValue;
            if (Array.isArray(value)) {
                displayValue = value.join(', ');
            } else {
                displayValue = String(value);
            }

            const icon = propertyIcons[key] || 'notes';
            
            html += `
                <div class="property-item">
                    <span class="material-icons property-icon">${icon}</span>
                    <div class="property-label">${key}</div>
                    <div class="property-value">${this.escapeHtml(displayValue)}</div>
                </div>
            `;
        });

        this.elements.frontmatterPreview.innerHTML = html;
    }

    extractFrontmatter(markdown) {
        const frontmatterRegex = /^---\s*([\s\S]+?)\s*---/;
        const match = markdown.match(frontmatterRegex);
        
        if (match) {
            try {
                return JSON.parse(match[1]);
            } catch (error) {
                console.error('Frontmatter解析エラー:', error);
                return null;
            }
        }
        return null;
    }

    removeFrontmatter(markdown) {
        const frontmatterRegex = /^---[\s\S]+?---\s*/;
        return markdown.replace(frontmatterRegex, '');
    }

    hidePreview() {
        this.elements.previewPlaceholder.style.display = 'flex';
        this.elements.previewContent.style.display = 'none';
    }

    showLoadingPreview() {
        this.elements.previewPlaceholder.style.display = 'none';
        this.elements.previewContent.style.display = 'block';
        this.elements.frontmatterPreview.innerHTML = '<div class="loading-placeholder">読み込み中...</div>';
        this.elements.markdownPreview.innerHTML = '<div class="loading-placeholder">読み込み中...</div>';
    }

    setLoading(loading) {
        this.isLoading = loading;
        
        if (loading) {
            this.elements.saveButton.classList.add('loading');
            this.elements.saveButton.disabled = true;
            this.elements.saveButtonText.innerHTML = '<div class="loading-spinner"></div><span>Saving...</span>';
        } else {
            this.elements.saveButton.classList.remove('loading');
            this.elements.saveButtonText.innerHTML = '<span class="material-icons">save</span>Save to Obsidian';
            // ボタンの状態を更新
            this.updateSaveButtonState();
        }
    }

    showStatus(message, type = 'info') {
        this.elements.statusMessage.textContent = message;
        this.elements.statusMessage.className = `status-message ${type}`;
        
        // メッセージを一定時間後に自動クリア（エラー以外）
        if (type !== 'error') {
            setTimeout(() => {
                this.elements.statusMessage.textContent = '';
                this.elements.statusMessage.className = 'status-message';
            }, 5000);
        }
    }

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    async loadTagHistory() {
        try {
            const response = await fetch('/api/tag_history');
            const data = await response.json();
            
            if (response.ok && data.status === 'success') {
                this.tagHistory = data.tags || [];
            }
        } catch (error) {
            console.error('タグ履歴の読み込みエラー:', error);
        }
    }

    handleTagInput(e) {
        const input = e.target.value;
        const cursorPos = e.target.selectionStart;
        
        // カンマで区切られたタグの配列を取得
        const tags = input.split(',');
        let currentTagIndex = 0;
        let currentPos = 0;
        
        // カーソル位置から現在編集中のタグを特定
        for (let i = 0; i < tags.length; i++) {
            const tagEnd = currentPos + tags[i].length;
            if (cursorPos <= tagEnd + (i < tags.length - 1 ? 1 : 0)) {
                currentTagIndex = i;
                break;
            }
            currentPos = tagEnd + 1;
        }
        
        const currentTag = tags[currentTagIndex].trim();
        
        if (currentTag.length > 0) {
            this.showSuggestions(currentTag, currentTagIndex);
        } else {
            this.hideSuggestions();
        }
    }

    handleTagKeydown(e) {
        const suggestionsDiv = this.elements.tagSuggestions;
        const suggestions = suggestionsDiv.querySelectorAll('.tag-suggestion-item');
        
        if (!suggestionsDiv.classList.contains('show') || suggestions.length === 0) {
            return;
        }

        switch (e.key) {
            case 'ArrowDown':
                e.preventDefault();
                this.selectedSuggestionIndex = Math.min(
                    this.selectedSuggestionIndex + 1,
                    suggestions.length - 1
                );
                this.updateSuggestionSelection(suggestions);
                break;
                
            case 'ArrowUp':
                e.preventDefault();
                this.selectedSuggestionIndex = Math.max(
                    this.selectedSuggestionIndex - 1,
                    0
                );
                this.updateSuggestionSelection(suggestions);
                break;
                
            case 'Enter':
            case 'Tab':
                e.preventDefault();
                if (this.selectedSuggestionIndex >= 0) {
                    const selectedSuggestion = suggestions[this.selectedSuggestionIndex];
                    this.selectSuggestion(selectedSuggestion.textContent);
                }
                break;
                
            case 'Escape':
                this.hideSuggestions();
                break;
        }
    }

    showSuggestions(currentTag, tagIndex) {
        const suggestionsDiv = this.elements.tagSuggestions;
        const filteredTags = this.tagHistory.filter(tag =>
            tag.toLowerCase().includes(currentTag.toLowerCase()) && tag !== currentTag
        );

        if (filteredTags.length === 0) {
            this.hideSuggestions();
            return;
        }

        const suggestionsHTML = filteredTags.slice(0, 8).map(tag => {
            const highlightedTag = this.highlightMatch(tag, currentTag);
            return `<div class="tag-suggestion-item">${highlightedTag}</div>`;
        }).join('');

        suggestionsDiv.innerHTML = suggestionsHTML;
        suggestionsDiv.classList.add('show');
        this.selectedSuggestionIndex = -1;
        this.currentTagIndex = tagIndex;
    }

    hideSuggestions() {
        const suggestionsDiv = this.elements.tagSuggestions;
        suggestionsDiv.classList.remove('show');
        this.selectedSuggestionIndex = -1;
    }

    updateSuggestionSelection(suggestions) {
        suggestions.forEach((suggestion, index) => {
            if (index === this.selectedSuggestionIndex) {
                suggestion.classList.add('selected');
            } else {
                suggestion.classList.remove('selected');
            }
        });
    }

    selectSuggestion(selectedTag) {
        const tagsInput = this.elements.tags;
        const tags = tagsInput.value.split(',');
        
        // 現在編集中のタグを選択されたタグに置換
        tags[this.currentTagIndex] = selectedTag;
        
        // タグをカンマで結合
        tagsInput.value = tags.join(', ');
        
        this.hideSuggestions();
        
        // カーソルを適切な位置に移動
        const newCursorPos = tags.slice(0, this.currentTagIndex + 1).join(', ').length;
        tagsInput.setSelectionRange(newCursorPos, newCursorPos);
        
        // プレビューを更新
        this.debouncedPreview();
    }

    highlightMatch(tag, searchTerm) {
        const regex = new RegExp(`(${searchTerm})`, 'gi');
        return tag.replace(regex, '<span class="tag-suggestion-highlight">$1</span>');
    }

    async loadTagHistory() {
        try {
            const response = await fetch('/api/tag_history');
            const data = await response.json();
            
            if (data.status === 'success') {
                this.tagHistory = data.tags || [];
            } else {
                console.error('タグ履歴の読み込みに失敗しました');
                this.tagHistory = [];
            }
        } catch (error) {
            console.error('タグ履歴の読み込みエラー:', error);
            this.tagHistory = [];
        }
    }
}

// DOMが読み込まれたらアプリを初期化
document.addEventListener('DOMContentLoaded', () => {
    new App();
});
