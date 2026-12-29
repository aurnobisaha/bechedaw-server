
const express = require("express");
const cors = require("cors");
const { MongoClient } = require("mongodb");
require("dotenv").config();

const app = express();

app.use(
  cors({
    origin: "http://localhost:3000",
    credentials: true,
  })
);

app.use(express.json());

const client = new MongoClient(process.env.MONGODB_URI);

async function startServer() {
  try {
    await client.connect();

    console.log("MongoDB Connected Successfully!");

    const database = client.db("bechedaw");
    const listingsCollection = database.collection("listings");

    // Home Route
    app.get("/", (req, res) => {
      res.send("Bechedaw Server is Running!");
    });

    // Get Featured Approved Listings
    app.get("/api/listings", async (req, res) => {
      try {
        const listings = await listingsCollection
          .find({
            status: "approved",
            isFeatured: true,
          })
          .toArray();

        res.status(200).json(listings);
      } catch (error) {
        console.error("Failed to fetch listings:", error);

        res.status(500).json({
          message: "Failed to fetch listings",
        });
      }
    });

    const PORT = process.env.PORT || 5000;

    app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
  } catch (error) {
    console.error("MongoDB Connection Failed:", error);
  }
}

startServer();
