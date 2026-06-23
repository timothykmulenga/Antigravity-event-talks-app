import os
import requests
import time
import xml.etree.ElementTree as ET
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

# Config for caching the release notes feed to avoid unnecessary network requests
CACHE_DURATION_SEC = 300  # 5 minutes
cache_data = {
    'last_updated': 0,
    'entries': []
}

FEED_URL = 'https://docs.cloud.google.com/feeds/bigquery-release-notes.xml'

def fetch_and_parse_feed():
    """Fetches the Atom feed and parses it into a list of structured release note entries."""
    headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
    }
    
    response = requests.get(FEED_URL, headers=headers)
    if response.status_code != 200:
        raise Exception(f"Failed to fetch feed: HTTP {response.status_code}")
        
    root = ET.fromstring(response.content)
    ns = {'atom': 'http://www.w3.org/2005/Atom'}
    
    parsed_entries = []
    
    for entry in root.findall('atom:entry', ns):
        title_el = entry.find('atom:title', ns)
        id_el = entry.find('atom:id', ns)
        updated_el = entry.find('atom:updated', ns)
        
        # Link elements might have rel="alternate" or just default href
        link_el = entry.find('atom:link[@rel="alternate"]', ns)
        if link_el is None:
            link_el = entry.find('atom:link', ns)
            
        content_el = entry.find('atom:content', ns)
        
        title = title_el.text.strip() if title_el is not None and title_el.text else 'Unknown Date'
        entry_id = id_el.text.strip() if id_el is not None and id_el.text else ''
        updated = updated_el.text.strip() if updated_el is not None and updated_el.text else ''
        link = link_el.attrib.get('href', '').strip() if link_el is not None else ''
        content = content_el.text.strip() if content_el is not None and content_el.text else ''
        
        # Parse content to categorize updates and extract headings (Feature, Change, Fix, Deprecated, etc.)
        # This will be useful for stats and client side filters
        categories = []
        lower_content = content.lower()
        if '<h3>feature</h3>' in lower_content:
            categories.append('Feature')
        if '<h3>change</h3>' in lower_content:
            categories.append('Change')
        if '<h3>fix</h3>' in lower_content:
            categories.append('Fix')
        if '<h3>deprecated</h3>' in lower_content:
            categories.append('Deprecated')
        if '<h3>announcement</h3>' in lower_content:
            categories.append('Announcement')
        if '<h3>resolved</h3>' in lower_content:
            categories.append('Resolved')
        if '<h3>known issue</h3>' in lower_content:
            categories.append('Known Issue')
            
        if not categories:
            categories.append('General')
            
        parsed_entries.append({
            'id': entry_id,
            'title': title,
            'updated': updated,
            'link': link,
            'content': content,
            'categories': categories
        })
        
    return parsed_entries

@app.route('/')
def index():
    """Serves the main web app index page."""
    return render_template('index.html')

@app.route('/api/notes')
def get_notes():
    """API endpoint to get the parsed release notes. Supports cached access or forced refresh."""
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    current_time = time.time()
    
    # Check if cache is expired or if force-refresh is requested
    if force_refresh or (current_time - cache_data['last_updated'] > CACHE_DURATION_SEC) or not cache_data['entries']:
        try:
            entries = fetch_and_parse_feed()
            cache_data['entries'] = entries
            cache_data['last_updated'] = current_time
            cache_status = 'fetched'
        except Exception as e:
            # If fetch fails but we have cached entries, fall back to cache
            if cache_data['entries']:
                entries = cache_data['entries']
                cache_status = 'fallback'
            else:
                return jsonify({'error': str(e)}), 500
    else:
        entries = cache_data['entries']
        cache_status = 'cached'
        
    return jsonify({
        'status': 'success',
        'cache': cache_status,
        'last_updated': cache_data['last_updated'],
        'count': len(entries),
        'entries': entries
    })

if __name__ == '__main__':
    # Running locally
    app.run(debug=True, host='127.0.0.1', port=5000)
