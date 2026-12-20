import { betterAuth } from "better-auth";
import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { jwt } from "better-auth/plugins";

import { client } from "./db.js";
import "dotenv/config";


export const auth = betterAuth({
    database: mongodbAdapter(client.db("booknook"), {
        client,
    }),

    emailAndPassword: {
        enabled: true,
    },

    secret: process.env.BETTER_AUTH_SECRET,
    baseURL: process.env.BETTER_AUTH_URL,

    trustedOrigins: [
        "http://localhost:3000",
        "https://booknook-navy.vercel.app"
    ],

    advanced: {
        defaultCookieAttributes: {
            sameSite: "none",
            secure: true,
            httpOnly: true,
        },
    },

    plugins: [jwt()],
});
