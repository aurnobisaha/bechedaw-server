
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
    const reviewsCollection = database.collection("reviews");

    // Home Route
    app.get("/", (req, res) => {
      res.send("Bechedaw Server is Running!");
    });

    // Get Approved Listings with Search and Filters
    app.get("/api/listings", async (req, res) => {
      try {
       const {
  search,
  featured,
  category,
  condition,
  minPrice,
  maxPrice,
  sort,
} = req.query;
        const query = {
          status: "approved",
        };

        if (featured === "true") {
          query.isFeatured = true;
        }

        if (search && typeof search === "string") {
          const searchRegex = new RegExp(
            search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
            "i"
          );

          query.$or = [
            { title: searchRegex },
            { description: searchRegex },
          ];
        }

        if (category && typeof category === "string") {
          query.category = category;
        }

        if (condition && typeof condition === "string") {
          query.condition = condition;
        }

        // Price Range Filter
        const priceFilter = {};

        if (
          minPrice &&
          typeof minPrice === "string" &&
          !isNaN(Number(minPrice))
        ) {
          priceFilter.$gte = Number(minPrice);
        }

        if (
          maxPrice &&
          typeof maxPrice === "string" &&
          !isNaN(Number(maxPrice))
        ) {
          priceFilter.$lte = Number(maxPrice);
        }

        if (Object.keys(priceFilter).length > 0) {
          query.price = priceFilter;
        }

        let sortOption = {};

if (sort === "price-low") {
  sortOption = { price: 1 };
} else if (sort === "price-high") {
  sortOption = { price: -1 };
} else if (sort === "newest") {
  sortOption = { createdAt: -1 };
}

const listings = await listingsCollection
  .find(query)
  .sort(sortOption)
  .toArray();

        res.status(200).json(listings);
      } catch (error) {
        console.error("Failed to fetch listings:", error);

        res.status(500).json({
          message: "Failed to fetch listings",
        });
      }
    });

    // Get Testimonials
    app.get("/api/testimonials", async (req, res) => {
      try {
        const testimonials = await reviewsCollection
          .aggregate([
            {
              $lookup: {
                from: "users",
                localField: "reviewerId",
                foreignField: "_id",
                as: "reviewer",
              },
            },
            {
              $unwind: {
                path: "$reviewer",
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $project: {
                reviewerName: {
                  $ifNull: ["$reviewer.name", "Community Member"],
                },
                comment: 1,
                rating: 1,
              },
            },
          ])
          .toArray();

        res.status(200).json(testimonials);
      } catch (error) {
        console.error("Failed to fetch testimonials:", error);

        res.status(500).json({
          message: "Failed to fetch testimonials",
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


