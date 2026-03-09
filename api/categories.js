// Vercel Serverless Function - Fetch Notion Categories

export default async function handler(req, res) {
  // Enable CORS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  // Handle OPTIONS request for CORS preflight
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  try {
    const notionApiKey = process.env.NOTION_API_KEY;
    const databaseId = process.env.NOTION_DATABASE_ID;

    if (!notionApiKey || !databaseId) {
      return res.status(500).json({ 
        error: 'Missing environment variables',
        message: 'NOTION_API_KEY or NOTION_DATABASE_ID not configured' 
      });
    }

    // Fetch database schema
    const response = await fetch(`https://api.notion.com/v1/databases/${databaseId}`, {
      headers: {
        'Authorization': `Bearer ${notionApiKey}`,
        'Notion-Version': '2022-06-28',
      },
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

    // Extract categories from Category property
    const categoryProperty = data.properties.Category;
    let categories = [];

    if (categoryProperty?.type === 'select' && categoryProperty.select?.options) {
      categories = categoryProperty.select.options.map((opt) => opt.name);
    }

    return res.status(200).json({
      categories,
    });
  } catch (error) {
    console.error('Error in categories handler:', error);
    return res.status(500).json({ 
      error: 'Internal server error',
      message: error.message 
    });
  }
}
