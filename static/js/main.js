document.addEventListener('DOMContentLoaded', () => {
    // State variables
    let allEntries = [];
    let activeCategory = 'all';
    let searchQuery = '';
    
    // Elements
    const refreshBtn = document.getElementById('refreshBtn');
    const refreshIcon = refreshBtn.querySelector('i');
    const cacheStatus = document.getElementById('cacheStatus');
    const notesFeed = document.getElementById('notesFeed');
    const skeletonLoader = document.getElementById('skeletonLoader');
    const emptyState = document.getElementById('emptyState');
    const resultsCount = document.getElementById('resultsCount');
    
    // Stats Elements
    const statTotalDays = document.getElementById('statTotalDays');
    const statFeatures = document.getElementById('statFeatures');
    const statFixes = document.getElementById('statFixes');
    const statOthers = document.getElementById('statOthers');
    
    // Search & Filters Elements
    const searchInput = document.getElementById('searchQuery');
    const clearSearchBtn = document.getElementById('clearSearchBtn');
    const filterChips = document.querySelectorAll('.filter-chip');
    const resetFiltersBtn = document.getElementById('resetFiltersBtn');
    
    // Modal Elements
    const tweetModal = document.getElementById('tweetModal');
    const closeModalBtn = document.getElementById('closeModalBtn');
    const modalSourceText = document.getElementById('modalSourceText');
    const tweetTextarea = document.getElementById('tweetTextarea');
    const charCount = document.getElementById('charCount');
    const progressCircle = document.getElementById('progressCircle');
    const tweetSubmitBtn = document.getElementById('tweetSubmitBtn');
    
    // Initialize Lucide Icons for static elements
    lucide.createIcons();
    
    // Initial Fetch
    fetchReleaseNotes();
    
    // Event Listeners
    refreshBtn.addEventListener('click', () => fetchReleaseNotes(true));
    resetFiltersBtn.addEventListener('click', resetFilters);
    
    // Search event
    searchInput.addEventListener('input', (e) => {
        searchQuery = e.target.value.toLowerCase().trim();
        clearSearchBtn.style.display = searchQuery ? 'flex' : 'none';
        filterAndRenderFeed();
    });
    
    clearSearchBtn.addEventListener('click', () => {
        searchInput.value = '';
        searchQuery = '';
        clearSearchBtn.style.display = 'none';
        filterAndRenderFeed();
    });
    
    // Filter chip clicks
    filterChips.forEach(chip => {
        chip.addEventListener('click', () => {
            filterChips.forEach(c => c.classList.remove('active'));
            chip.classList.add('active');
            activeCategory = chip.dataset.category;
            filterAndRenderFeed();
        });
    });
    
    // Modal close events
    closeModalBtn.addEventListener('click', closeTweetModal);
    tweetModal.addEventListener('click', (e) => {
        if (e.target === tweetModal) closeTweetModal();
    });
    
    // Textarea input event for char count
    tweetTextarea.addEventListener('input', updateCharCount);
    
    // Click on "Post to X" button
    tweetSubmitBtn.addEventListener('click', () => {
        const tweetText = tweetTextarea.value;
        if (tweetText.length > 280) return; // double check
        
        const twitterIntentUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(tweetText)}`;
        window.open(twitterIntentUrl, '_blank');
        closeTweetModal();
    });
    
    // Delegated click handler on the feed container to open the Tweet Modal
    notesFeed.addEventListener('click', (e) => {
        const tweetBtn = e.target.closest('.block-tweet-btn');
        if (tweetBtn) {
            e.stopPropagation();
            const block = tweetBtn.closest('.tweetable-block');
            const card = tweetBtn.closest('.feed-card');
            
            const date = card.dataset.date;
            const link = card.dataset.link;
            
            // Clean up the text: clone block, remove the tweet button, get innerText
            const blockClone = block.cloneNode(true);
            const btnInClone = blockClone.querySelector('.block-tweet-btn');
            if (btnInClone) btnInClone.remove();
            
            const rawText = blockClone.innerText.trim();
            openTweetModal(rawText, date, link);
        }
    });

    /**
     * Fetches release notes from the server API
     * @param {boolean} forceRefresh whether to tell server to ignore cache
     */
    async function fetchReleaseNotes(forceRefresh = false) {
        showLoading(true);
        const url = `/api/notes${forceRefresh ? '?refresh=true' : ''}`;
        
        try {
            const response = await fetch(url);
            const data = await response.json();
            
            if (data.status === 'success') {
                allEntries = data.entries;
                updateCacheStatus(data.cache, data.last_updated);
                computeAndRenderStats(allEntries);
                filterAndRenderFeed();
            } else {
                showError("Could not retrieve notes: " + (data.error || "Unknown error"));
            }
        } catch (error) {
            console.error("Fetch error:", error);
            showError("Network error. Please try again later.");
        } finally {
            showLoading(false);
        }
    }

    /**
     * Shows/hides loading spinner and skeleton loader
     */
    function showLoading(isLoading) {
        if (isLoading) {
            refreshIcon.classList.add('spinning');
            refreshBtn.disabled = true;
            skeletonLoader.style.display = 'flex';
            notesFeed.style.display = 'none';
            emptyState.style.display = 'none';
            
            cacheStatus.className = 'cache-indicator loading';
            cacheStatus.querySelector('.indicator-text').textContent = 'Fetching feed...';
        } else {
            refreshIcon.classList.remove('spinning');
            refreshBtn.disabled = false;
            skeletonLoader.style.display = 'none';
            notesFeed.style.display = 'flex';
        }
    }

    /**
     * Update the visual indicator of whether data is cached or freshly fetched
     */
    function updateCacheStatus(status, timestamp) {
        cacheStatus.className = `cache-indicator ${status}`;
        
        const dateStr = new Date(timestamp * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        
        if (status === 'fetched') {
            cacheStatus.querySelector('.indicator-text').textContent = `Refreshed at ${dateStr}`;
        } else if (status === 'cached') {
            cacheStatus.querySelector('.indicator-text').textContent = `Loaded (Cached at ${dateStr})`;
        } else {
            cacheStatus.querySelector('.indicator-text').textContent = `Offline Mode (Local Backup)`;
        }
    }

    /**
     * Compute aggregate metrics and render stats on the cards at the top
     */
    function computeAndRenderStats(entries) {
        let featureCount = 0;
        let fixCount = 0;
        let otherCount = 0;
        
        entries.forEach(entry => {
            const contentLower = entry.content.toLowerCase();
            
            // Count occurrences of Feature/Fix h3 tags inside the content HTML
            const featureMatches = (contentLower.match(/<h3>feature<\/h3>/g) || []).length;
            const fixMatches = (contentLower.match(/<h3>fix<\/h3>/g) || []).length;
            
            // Find total headings inside the entry to determine changes
            const totalHeadings = (contentLower.match(/<h3>.*?<\/h3>/g) || []).length;
            const changesAndOthers = Math.max(0, totalHeadings - featureMatches - fixMatches);
            
            featureCount += featureMatches;
            fixCount += fixMatches;
            otherCount += changesAndOthers;
            
            // Fallback for general updates with no explicit h3 category headings
            if (totalHeadings === 0) {
                otherCount += 1;
            }
        });
        
        statTotalDays.textContent = entries.length;
        statFeatures.textContent = featureCount;
        statFixes.textContent = fixCount;
        statOthers.textContent = otherCount;
    }

    /**
     * Filters release notes based on search inputs and category selection, then renders them.
     */
    function filterAndRenderFeed() {
        const filtered = allEntries.filter(entry => {
            // Category check
            const matchesCategory = activeCategory === 'all' || entry.categories.includes(activeCategory);
            
            // Search text check
            let matchesSearch = true;
            if (searchQuery) {
                const dateText = entry.title.toLowerCase();
                const contentText = entry.content.toLowerCase();
                matchesSearch = dateText.includes(searchQuery) || contentText.includes(searchQuery);
            }
            
            return matchesCategory && matchesSearch;
        });
        
        renderFeed(filtered);
    }

    /**
     * Helper to enhance content HTML string by wrapping paragraphs and list items 
     * in interactive blocks containing floating Tweet buttons.
     */
    function enhanceContentHtml(htmlContent) {
        const tempDiv = document.createElement('div');
        tempDiv.innerHTML = htmlContent;
        
        // Find all p and li tags, and wrap or decorate them
        const paragraphs = tempDiv.querySelectorAll('p');
        const listItems = tempDiv.querySelectorAll('li');
        const headings = tempDiv.querySelectorAll('h3');
        
        // Enhance paragraphs
        paragraphs.forEach(p => {
            p.classList.add('tweetable-block');
            p.appendChild(createTweetButton());
        });
        
        // Enhance list items
        listItems.forEach(li => {
            li.classList.add('tweetable-block');
            li.appendChild(createTweetButton());
        });
        
        // Return transformed innerHTML
        return tempDiv.innerHTML;
    }

    /**
     * Create floating HTML Tweet Button element
     */
    function createTweetButton() {
        const btn = document.createElement('button');
        btn.className = 'block-tweet-btn';
        btn.setAttribute('title', 'Draft a Tweet about this update');
        btn.innerHTML = '<i data-lucide="twitter"></i>';
        return btn;
    }

    /**
     * Renders feed cards inside the UI
     */
    function renderFeed(entries) {
        notesFeed.innerHTML = '';
        
        if (entries.length === 0) {
            emptyState.style.display = 'flex';
            resultsCount.textContent = 'Showing 0 updates';
            return;
        }
        
        emptyState.style.display = 'none';
        
        const countText = entries.length === allEntries.length 
            ? 'Showing all updates' 
            : `Showing ${entries.length} of ${allEntries.length} updates`;
        resultsCount.textContent = countText;
        
        entries.forEach((entry, index) => {
            const card = document.createElement('article');
            card.className = 'feed-card';
            card.style.animationDelay = `${index * 0.05}s`;
            card.dataset.date = entry.title;
            card.dataset.link = entry.link;
            
            // Build badges HTML
            const badgesHtml = entry.categories.map(cat => {
                const className = cat.toLowerCase().replace(' ', '-');
                return `<span class="card-badge badge-${className}">${cat}</span>`;
            }).join('');
            
            // Decorate and enhance the entry content
            const enhancedContent = enhanceContentHtml(entry.content);
            
            card.innerHTML = `
                <div class="card-header">
                    <div class="card-date">
                        <span class="date-bar"></span>
                        <span>${entry.title}</span>
                    </div>
                    <div class="card-badges">
                        ${badgesHtml}
                    </div>
                </div>
                <div class="card-content">
                    ${enhancedContent}
                </div>
            `;
            
            notesFeed.appendChild(card);
        });
        
        // Process new Lucide icons inside cards
        lucide.createIcons();
    }

    /**
     * Resets search query and filter chips back to defaults
     */
    function resetFilters() {
        searchInput.value = '';
        searchQuery = '';
        clearSearchBtn.style.display = 'none';
        
        filterChips.forEach(c => c.classList.remove('active'));
        filterChips[0].classList.add('active'); // "All Updates" chip
        activeCategory = 'all';
        
        filterAndRenderFeed();
    }

    /**
     * Opens the Tweet Composer Modal with a pre-configured, optimized text draft
     */
    function openTweetModal(rawText, date, link) {
        modalSourceText.textContent = rawText;
        
        // Calculate the maximum length of selected text to fit under standard 280-char Twitter limit.
        // We structure the tweet as:
        // BigQuery Update ({date}):
        // "{text}"
        //
        // Read more: {link}
        // #BigQuery #GoogleCloud
        
        const hashTags = "#BigQuery #GoogleCloud";
        const metaTemplate = `BigQuery Update (${date}):\n""\n\nRead more: ${link}\n${hashTags}`;
        const overheadLen = metaTemplate.length;
        const maxTweetLen = 280;
        
        let targetText = rawText;
        if (targetText.length + overheadLen > maxTweetLen) {
            // Allocate space and add ellipses
            const allowedLen = maxTweetLen - overheadLen - 3;
            targetText = rawText.substring(0, allowedLen) + '...';
        }
        
        const initialTweetText = `BigQuery Update (${date}):\n"${targetText}"\n\nRead more: ${link}\n${hashTags}`;
        
        tweetTextarea.value = initialTweetText;
        updateCharCount();
        
        tweetModal.classList.add('open');
        tweetTextarea.focus();
    }

    /**
     * Closes the Tweet Composer Modal
     */
    function closeTweetModal() {
        tweetModal.classList.remove('open');
    }

    /**
     * Updates character counter text and SVG circle outline loading color/progress.
     */
    function updateCharCount() {
        const text = tweetTextarea.value;
        const length = text.length;
        const limit = 280;
        
        charCount.textContent = length;
        
        // SVG circle stroke dash calculations
        // Circumference of radius 14 is 87.964, round to 88
        const maxStrokeOffset = 88;
        let offset = maxStrokeOffset - (length / limit) * maxStrokeOffset;
        
        if (length > limit) {
            offset = 0; // Filled
        }
        
        progressCircle.style.strokeDashoffset = offset;
        
        // Apply color warning segments and control buttons
        if (length > limit) {
            progressCircle.className.baseVal = "progress-bar danger";
            charCount.style.color = "var(--dep-color)";
            tweetSubmitBtn.disabled = true;
            tweetSubmitBtn.style.opacity = 0.5;
            tweetSubmitBtn.style.cursor = "not-allowed";
        } else if (length >= limit - 20) {
            progressCircle.className.baseVal = "progress-bar warning";
            charCount.style.color = "var(--change-color)";
            tweetSubmitBtn.disabled = false;
            tweetSubmitBtn.style.opacity = 1;
            tweetSubmitBtn.style.cursor = "pointer";
        } else {
            progressCircle.className.baseVal = "progress-bar";
            charCount.style.color = "var(--text-secondary)";
            tweetSubmitBtn.disabled = false;
            tweetSubmitBtn.style.opacity = 1;
            tweetSubmitBtn.style.cursor = "pointer";
        }
    }

    /**
     * Utility to display modal errors in UI
     */
    function showError(message) {
        notesFeed.innerHTML = `
            <div class="empty-state">
                <i data-lucide="alert-circle" class="empty-icon" style="color: var(--dep-color);"></i>
                <h3>An error occurred</h3>
                <p>${message}</p>
                <button id="retryBtn" class="btn btn-primary">Try Again</button>
            </div>
        `;
        
        const retryBtn = document.getElementById('retryBtn');
        if (retryBtn) {
            retryBtn.addEventListener('click', () => fetchReleaseNotes(true));
        }
        lucide.createIcons();
    }
});
