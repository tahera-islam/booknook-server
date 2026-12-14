import { ObjectId } from "mongodb";
import express from "express";
import cors from "cors";
import { toNodeHandler, fromNodeHeaders } from "better-auth/node";

import { auth } from "./auth.js";
import { client, connectToMongoDB } from "./db.js";
import { createRemoteJWKSet, jwtVerify } from "jose";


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

const JWKS = createRemoteJWKSet(
    new URL("/api/auth/jwks", process.env.BETTER_AUTH_URL)
);




const verifyUser = async (req, res, next) => {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).send({
            message: "Please login first!",
        });
    }

    const token = authHeader.split(" ")[1];

    const verifiedToken = await jwtVerify(token, JWKS, {
        issuer: process.env.BETTER_AUTH_URL,
        audience: process.env.BETTER_AUTH_URL,
    }).catch(() => null);

    if (!verifiedToken) {
        return res.status(401).send({
            message: "Invalid or expired token!",
        });
    }

    req.user = verifiedToken.payload;

    next();
};





app.post("/books", verifyUser, async (req, res) => {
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

app.get("/books/:id", async (req, res) => {
    const id = req.params.id;

    const database = client.db("booknook");
    const booksCollection = database.collection("books");

    const book = await booksCollection.findOne({
        _id: new ObjectId(id),
    });

    if (!book) {
        return res.status(404).send({
            message: "Book not found!",
        });
    }

    res.send(book);
});

app.patch("/books/:id", verifyUser, async (req, res) => {
    const id = req.params.id;

    const { title, author, image, category, description } = req.body;

    const database = client.db("booknook");
    const booksCollection = database.collection("books");

    const result = await booksCollection.updateOne(
        { _id: new ObjectId(id) },
        {
            $set: {
                title,
                author,
                image,
                category,
                description,
            },
        }
    );

    if (result.matchedCount === 0) {
        return res.status(404).send({
            message: "Book not found!",
        });
    }

    res.send({
        message: "Book updated successfully!",
    });
});


app.delete("/books/:id", verifyUser, async (req, res) => {
    const id = req.params.id;

    const database = client.db("booknook");
    const booksCollection = database.collection("books");

    const result = await booksCollection.deleteOne({
        _id: new ObjectId(id),
    });

    if (result.deletedCount === 0) {
        return res.status(404).send({
            message: "Book not found!",
        });
    }

    res.send({
        message: "Book deleted successfully!",
    });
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


