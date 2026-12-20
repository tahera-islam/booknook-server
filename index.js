import { ObjectId } from "mongodb";
import express from "express";
import cors from "cors";
import { toNodeHandler, fromNodeHeaders } from "better-auth/node";

import { auth } from "./auth.js";
import { client, connectToMongoDB } from "./db.js";
import { createRemoteJWKSet, jwtVerify } from "jose";


const app = express();


const PORT = 5000;

app.use(cors({
    origin: [
        "http://localhost:3000",
        "https://booknook-navy.vercel.app"
    ],
    credentials: true
}));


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
    }).catch((error) => {
        console.log("JWT Verification Error:", error);
        return null;
    });

    if (!verifiedToken) {
        return res.status(401).send({
            message: "Invalid or expired token!",
        });
    }

    req.user = verifiedToken.payload;

    next();
};






app.post("/books", verifyUser, async (req, res) => {
    const { title, author, image, category, description, totalCopies } = req.body;

    if (!title || !author || !image || !category || !description) {
        return res.status(400).send({
            message: "Please provide all book information.",
        });
    }
    if (!Number.isInteger(Number(totalCopies)) || Number(totalCopies) < 1) {
        return res.status(400).send({
            message: "Total copies must be a positive whole number."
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
        totalCopies: Number(totalCopies),
        availableCopies: Number(totalCopies),

        userId: req.user.sub,
        userName: req.user.name,
        userEmail: req.user.email,
        createdAt: new Date(),
    };

    const result = await booksCollection.insertOne(newBook);

    res.status(201).send({
        message: "Book added successfully!",
        insertedId: result.insertedId,
    });
});

app.get("/my-books", verifyUser, async (req, res) => {
    const database = client.db("booknook");
    const booksCollection = database.collection("books");

    const myBooks = await booksCollection.find({
        userId: req.user.sub,
    }).toArray();

    res.send(myBooks);
});


app.post("/borrows", verifyUser, async (req, res) => {

    const { bookId, returnDate } = req.body;

    if (!bookId || !returnDate) {
        return res.status(400).send({
            message: "Book ID and return date are required."
        });
    }

    if (!ObjectId.isValid(bookId)) {
        return res.status(400).send({
            message: "Invalid book ID."
        });
    }
    const parsedReturnDate = new Date(returnDate);

    if (
        Number.isNaN(parsedReturnDate.getTime()) ||
        parsedReturnDate <= new Date()
    ) {
        return res.status(400).send({
            message: "Please provide a valid future return date."
        });
    }

    // Database and Collections
    const database = client.db("booknook");

    const booksCollection = database.collection("books");
    const borrowsCollection = database.collection("borrows");
    const book = await booksCollection.findOne({
        _id: new ObjectId(bookId),
    });
    if (!book) {
        return res.status(404).send({
            message: "Book not found."
        });
    }
    if (book.availableCopies < 1) {
        return res.status(400).send({
            message: "Sorry, this book is currently unavailable."
        });
    }
    const existingBorrow = await borrowsCollection.findOne({
        bookId: new ObjectId(bookId),
        userId: req.user.sub,
        status: "borrowed",
    });

    if (existingBorrow) {
        return res.status(400).send({
            message: "You have already borrowed this book."
        });
    }
    const updateResult = await booksCollection.updateOne(
        {
            _id: new ObjectId(bookId),
            availableCopies: { $gt: 0 },
        },
        {
            $inc: { availableCopies: -1 },
        }
    );

    if (updateResult.modifiedCount === 0) {
        return res.status(400).send({
            message: "No copies are currently available."
        });
    }
    const newBorrow = {
        bookId: new ObjectId(bookId),
        bookTitle: book.title,
        bookImage: book.image,

        userId: req.user.sub,
        userEmail: req.user.email,

        borrowDate: new Date(),
        returnDate: parsedReturnDate,

        status: "borrowed",
    };

    const borrowResult = await borrowsCollection.insertOne(newBorrow);
    res.status(201).send({
        message: "Book borrowed successfully!",
        insertedId: borrowResult.insertedId,
    });

});

app.get("/borrows", verifyUser, async (req, res) => {

    const database = client.db("booknook");

    const borrowsCollection = database.collection("borrows");

    const result = await borrowsCollection.find({
        userId: req.user.sub,
    }).toArray();

    res.send(result);

});


app.delete("/borrows/:id", verifyUser, async (req, res) => {

    const { id } = req.params;

    if (!ObjectId.isValid(id)) {
        return res.status(400).send({
            message: "Invalid borrow ID."
        });
    }

    const database = client.db("booknook");

    const borrowsCollection = database.collection("borrows");
    const booksCollection = database.collection("books");

    const borrow = await borrowsCollection.findOne({
        _id: new ObjectId(id),
        userId: req.user.sub,
        status: "borrowed"
    });

    if (!borrow) {
        return res.status(404).send({
            message: "Borrow record not found."
        });
    }

    await borrowsCollection.updateOne(
        { _id: new ObjectId(id) },
        {
            $set: {
                status: "returned",
                actualReturnDate: new Date()
            }
        }
    );

    await booksCollection.updateOne(
        { _id: borrow.bookId },
        {
            $inc: {
                availableCopies: 1
            }
        }
    );

    res.send({
        message: "Book returned successfully!"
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
        {
            _id: new ObjectId(id),
            userId: req.user.sub,
        },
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
        userId: req.user.sub,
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

const startServer = async () => {
    await connectToMongoDB();

    app.listen(PORT, () => {
        console.log(`Server is running at ${PORT}`);
    });
};


app.use((error, req, res, next) => {
    console.error(error);

    res.status(500).send({
        message: "Something went wrong!",
    });
});


startServer();


