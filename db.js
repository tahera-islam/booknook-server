import { MongoClient } from "mongodb";
import "dotenv/config";

const client = new MongoClient(process.env.MONGODB_URL);

export async function connectToMongoDB() {
    try {
        await client.connect();
        console.log("Database Name:", client.db("booknook").databaseName);

        console.log("You successfully connected to MongoDB!");

        return client;
    } catch (error) {
        console.error("MongoDB connection failed:", error);
        throw error;
    }
}

export { client };
