// Load Express
const express = require('express');

// Create the Express app
const app = express();

// Read JSON sent in the body of a request (needed for POST and PUT later)
app.use(express.json());

// CORS: allow the front-end to call this server
app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,HEAD,OPTIONS,POST,PUT,DELETE');
    res.setHeader('Access-Control-Allow-Headers', 'Origin, Accept, X-Requested-With, Content-Type');

    if (req.method === 'OPTIONS') {
        return res.sendStatus(200);
    }
    next();
});

// Message showing the server is running
app.get('/', (req, res) => {
    res.send('After School Hub API is running. Try /lessons');
});

// Start the server 
const port = process.env.PORT || 3000;
app.listen(port, () => {
    console.log(`Server running on port ${port}`);
});