
import "dotenv/config";
import { betterAuth } from "better-auth";
import { MongoClient } from "mongodb";
import { mongodbAdapter } from "@better-auth/mongo-adapter";

const client = new MongoClient(process.env.MONGODB_URI);
const database = client.db("bechedaw");

export const auth = betterAuth({
  database: mongodbAdapter(database, {
    client,
  }),

  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,

  trustedOrigins: ["http://localhost:3000"],

  emailAndPassword: {
    enabled: true,
    minPasswordLength: 6,
    autoSignIn: false,
  },

  user: {
    additionalFields: {
      accountType: {
        type: "string",
        required: true,
        input: true,
        defaultValue: "buy",
      },
      role: {
        type: "string",
        required: true,
        input: false,
        defaultValue: "user",
      },
      sellerStatus: {
        type: "string",
        required: true,
        input: false,
        defaultValue: "none",
      },
    },
  },

  databaseHooks: {
    user: {
      create: {
        before: async (user) => {
          const isSeller = user.accountType === "sell";

          return {
            data: {
              ...user,
              role: isSeller ? "seller" : "user",
              sellerStatus: isSeller ? "pending" : "none",
            },
          };
        },
      },
    },
  },
});
