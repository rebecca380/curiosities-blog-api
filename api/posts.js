// Vercel Serverless Function - Fetch Notion Posts

export default async function handler(req, res) {
  // Enable CORS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  // Handle OPTIONS request for CORS preflight
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const { page = 1, perPage = 9, category } = req.query;

  try {
    const notionApiKey = process.env.NOTION_API_KEY;
    const databaseId = process.env.NOTION_DATABASE_ID;

    if (!notionApiKey || !databaseId) {
      return res.status(500).json({ 
        error: 'Missing environment variables',
        message: 'NOTION_API_KEY or NOTION_DATABASE_ID not configured' 
      });
    }

    // Build filter
    const filter = category ? {
      property: 'Category',
      select: {
        equals: category,
      },
    } : undefined;

    // Fetch from Notion
    const response = await fetch(`https://api.notion.com/v1/databases/${databaseId}/query`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${notionApiKey}`,
        'Notion-Version': '2022-06-28',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        filter,
        sorts: [
          {
            property: 'Published',
            direction: 'descending',
          },
        ],
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('Notion API error:', response.status, errorText);
      return res.status(response.status).json({ 
        error: 'Notion API error',
        details: errorText 
      });
    }

    const data = await response.json();

    // Process posts
    const posts = await Promise.all(
      data.results
        .filter((page) => {
          const status = page.properties.Status?.select?.name || '';
          return status.toLowerCase() === 'published';
        })
        .map(async (page) => {
          const props = page.properties;

          // Extract title
          const title = props.Title?.title?.map(t => t.plain_text).join('') || 'Untitled';
          
          // Extract author
          const author = props.Author?.rich_text?.map(t => t.plain_text).join('') || 'Curiosities AI Team';
          
          // Extract dates
          const published = props.Published?.date?.start || new Date().toISOString();
          
          // Extract category
          const category = props.Category?.select?.name || 'Parenting';
          
          // Extract status
          const status = props.Status?.select?.name || 'Draft';
          
          // Generate slug
          let slug = props.Slug?.rich_text?.map(t => t.plain_text).join('') || '';
          if (!slug) {
            slug = title
              .toLowerCase()
              .replace(/[^a-z0-9\s-]/g, '')
              .replace(/\s+/g, '-')
              .replace(/-+/g, '-')
              .trim();
          }

          // Get excerpt
          let excerpt = props.Excerpt?.rich_text?.map(t => t.plain_text).join('') || '';
          
          // Get featured image
          let featuredImage = undefined;
          if (props['Featured Image']?.files?.[0]) {
            const file = props['Featured Image'].files[0];
            featuredImage = file.file?.url || file.external?.url;
          }

          // Fetch content blocks
          let content = '';
          try {
            const blocksResponse = await fetch(
              `https://api.notion.com/v1/blocks/${page.id}/children`,
              {
                headers: {
                  'Authorization': `Bearer ${notionApiKey}`,
                  'Notion-Version': '2022-06-28',
                },
              }
            );

            if (blocksResponse.ok) {
              const blocksData = await blocksResponse.json();
              
              // Extract plain text from blocks for excerpt if needed
              const plainContent = blocksData.results
                .map((block) => {
                  const blockType = block.type;
                  const richText = block[blockType]?.rich_text || [];
                  return richText.map(t => t.plain_text).join('');
                })
                .join(' ');

              // Generate excerpt if not provided
              if (!excerpt && plainContent) {
                const cleaned = plainContent.replace(/\s+/g, ' ').trim();
                const sentences = cleaned.match(/[^.!?]+[.!?]+/g) || [];
                excerpt = sentences.slice(0, 2).join(' ').trim();
                if (excerpt.length > 200) {
                  excerpt = excerpt.substring(0, 200);
                  const lastSpace = excerpt.lastIndexOf(' ');
                  if (lastSpace > 0) {
                    excerpt = excerpt.substring(0, lastSpace);
                  }
                  excerpt += '...';
                }
              }

              content = plainContent;
            }
          } catch (err) {
            console.error('Error fetching blocks:', err);
          }

          return {
            id: page.id,
            title,
            slug,
            excerpt,
            content,
            author,
            published,
            category,
            status,
            featuredImage,
          };
        })
    );

    // Apply pagination
    const total = posts.length;
    const totalPages = Math.ceil(total / perPage);
    const start = (page - 1) * perPage;
    const end = start + perPage;
    const paginatedPosts = posts.slice(start, end);

    return res.status(200).json({
      posts: paginatedPosts,
      totalPages,
      total,
    });
  } catch (error) {
    console.error('Error in posts handler:', error);
    return res.status(500).json({ 
      error: 'Internal server error',
      message: error.message 
    });
  }
}
