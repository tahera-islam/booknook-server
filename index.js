import express from "express";
import cors from "cors";
import { toNodeHandler } from "better-auth/node";

import { auth } from "./auth.js";
import { client, connectToMongoDB } from "./db.js";


const app = express();


const PORT = 5000;

app.use(
    cors({
        origin: "http://localhost:3000",
        credentials: true,
    })
);


app.all("/api/auth/*splat", toNodeHandler(auth));

app.use(express.json());



app.post("/books", async (req, res) => {
    const { title, author, image, category, description } = req.body;

    if (!title || !author || !image || !category || !description) {
        return res.status(400).send({
            message: "Please provide all book information.",
        });
    }



    const database = client.db("booknook");
    const booksCollection = database.collection("books");

    const newBook = {
        title,
        author,
        image,
        category,
        description,
        createdAt: new Date(),
    };

    const result = await booksCollection.insertOne(newBook);

    res.status(201).send({
        message: "Book added successfully!",
        insertedId: result.insertedId,
    });
});

app.get("/books", async (req, res) => {
    const database = client.db("booknook");
    const booksCollection = database.collection("books");

    const books = await booksCollection.find().toArray();

    res.send(books);
});



app.get("/", (req, res) => {
    res.send({ message: "Server is running fine!" });
});

async function startServer() {
    await connectToMongoDB();

    app.listen(PORT, () => {
        console.log(`Server is running at ${PORT}`);
    });
}



app.use((error, req, res, next) => {
    console.error(error);

    res.status(500).send({
        message: "Something went wrong!",
    });
});


startServer();


