// Load Express, MongoDB driver and path
const express = require('express');
const { MongoClient, ObjectId } = require('mongodb');
const path = require('path');

// Create the Express app
const app = express();      // The server
const client = new MongoClient(process.env.MONGODB_URI);        // Connection to MongoDB
let db;     // Set once connected

// Logger Middleware: prints the time, method and URL of every request
function logger(req, res, next) {
    console.log(`${new Date().toISOString()} ${req.method} ${req.url}`);
    next();     // Without this, the request would hang forever
}

app.use(logger);

// Read JSON sent in the body of POST and PUT requests
app.use(express.json());

// CORS: allow the front-end to call this server
app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,HEAD,OPTIONS,POST,PUT,DELETE');
    res.setHeader('Access-Control-Allow-Headers', 'Origin, Accept, X-Requested-With, Content-Type');

    // Answer the browser's preflight (OPTIONS) request straight away
    if (req.method === 'OPTIONS') {
        return res.sendStatus(200);
    }
    next();
});

// Send the image if it's in the images folder
app.use('/images', express.static(path.resolve(__dirname, 'images')));

// If the image doesn't exist, send an error message
app.use('/images', (req, res) => {
    res.status(404).json({ error: 'Image not found' });
});

// Message showing the server is running
app.get('/', (req, res) => {
    res.send('After School Hub API is running. Try /lessons');
});

// GET all lessons from the database
app.get('/lessons', async (req, res, next) => {
    try {
        const lessons = await db.collection('lessons').find({}).toArray();
        res.json(lessons);
    } catch (error) {
        next(error);
    }
});

// Search lessons by topic, location, price or space
app.get('/search', async (req, res, next) => {
    try {
        // Get the search text from the url
        const searchText = (req.query.q || '').trim().toLowerCase();

        const lessons = await db.collection('lessons').find({}).toArray();

        // If search is empty, return all lessons
        if (searchText === '') {
            return res.json(lessons);
        }

        // Only keep lessons that match the search text
        const results = lessons.filter(lesson =>
            lesson.topic.toLowerCase().includes(searchText) ||
            lesson.location.toLowerCase().includes(searchText) ||
            String(lesson.price).includes(searchText) ||
            String(lesson.space).includes(searchText)
        );

        res.json(results);
    } catch (error) {
        next(error);
    }
});

// Get all teachers
app.get('/teachers', async (req, res, next) => {
    try {
        const teachers = await db.collection('teachers').find({}).toArray();
        res.json(teachers);
    } catch (error) {
        next(error);
    }
});

// Get all the lessons taught by one teacher
app.get('/teachers/:id/lessons', async (req, res, next) => {
    try {
        // Error message if the id is not a valid MongoDB ObjectId
        if (!ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ error: 'Invalid teacher id' });
        }

        // Find the teacher
        const teacher = await db.collection('teachers').findOne({
            _id: new ObjectId(req.params.id)        // Converts text from the URL into MongoDB ObjectId
        });

        // Error message if no teacher has that id
        if (!teacher) {
            return res.status(404).json({ error: 'Teacher not found' });
        }

        // Turn the teacher's lesson ids into ObjectIds and find those lessons
        const lessonIds = teacher.lessonIDs.map(id => new ObjectId(id));
        const lessons = await db.collection('lessons').find({
            _id: { $in: lessonIds }
        }).toArray();

        res.json(lessons);
    } catch (error) {
        next(error);
    }
});

// Get the number of spaces bought for one lesson
app.get('/enrolment/:lessonid', async (req, res, next) => {
    try {
        const lessonId = req.params.lessonid;       // Get the lesson id from the URL

        // Error message if lessonId is not a valid MongoDB ObjectId
        if (!ObjectId.isValid(lessonId)) {
            return res.status(400).json({ error: 'Invalid lesson id' });
        }

        // Check the lesson exists
        const lesson = await db.collection('lessons').findOne({ _id: new ObjectId(lessonId) });
        if (!lesson) {
            return res.status(404).json({ error: 'Lesson not found' });
        }

        // Find every order that includes this lesson
        const orders = await db.collection('orders').find({ 'lessons.lessonID': lessonId }).toArray();

        // Add up the spaces bought for this lesson
        let enrolment = 0;
        for (const order of orders) {
            for (const item of order.lessons) {
                if (item.lessonID === lessonId) {
                    enrolment += item.spaces;
                }
            }
        }

        res.json({ lessonID: lessonId, topic: lesson.topic, enrolment: enrolment });
    } catch (error) {
        next(error);
    }
});

// POST a new order to the database
app.post('/orders', async (req, res, next) => {
    try {
        const order = req.body;

        // Check the order has a name, phone and at least one lesson
        if (!order.name || !order.phone || !Array.isArray(order.lessons) || order.lessons.length === 0) {
            return res.status(400).json({ error: 'Name, phone and at least one lesson are required' });
        }

        // Saves the order as a new document in the orders collection (insertOne(order))
        const result = await db.collection('orders').insertOne(order);
        res.status(201).json({ msg: 'Order saved', insertedId: result.insertedId });
    } catch (error) {
        next(error);
    }
});

// PUT: update any field of a lesson by its id
app.put('/lessons/:id', async (req, res, next) => {
    try {
        // Error message if the id is not a valid MongoDB ObjectId
        if (!ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ error: 'Invalid lesson id' });
        }

        // Update the lesson with the new values sent in the request
        const result = await db.collection('lessons').updateOne(
            { _id: new ObjectId(req.params.id) },       // Which lesson to update
            { $set: req.body }      // What to change
        );

        // Error message if no lesson had that id
        if (result.matchedCount === 0) {
            return res.status(404).json({ error: 'Lesson not found' });
        }

        res.json({ msg: 'Lesson updated' });
    } catch (error) {
        next(error);
    }
});

// Error handler: catches errors from the routes
app.use((err, req, res, next) => {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
});

// Start the server 
async function startServer() {
    try {
        // Connects to MongoDB first
        await client.connect();
        console.log('Connected to MongoDB');
        db = client.db('afterschoolhub');

        // Listens on Render's port (10000), or 3000 locally 
        const port = process.env.PORT || 3000;
        app.listen(port, () => {
            console.log(`Server running on port ${port}`);
        });
    } catch (error) {
        console.error('MongoDB connection failed:', error);
    }
}

startServer();