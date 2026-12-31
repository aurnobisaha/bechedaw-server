
import express from "express";
import cors from "cors";
import { MongoClient, ObjectId } from "mongodb";
import dotenv from "dotenv";
import { toNodeHandler, fromNodeHeaders } from "better-auth/node";
import { auth } from "./auth.js";

dotenv.config();

const app = express();

app.use(
  cors({
    origin: "http://localhost:3000",
    credentials: true,
  })
);

app.all("/api/auth/*splat", toNodeHandler(auth));
app.use(express.json());

const client = new MongoClient(process.env.MONGODB_URI);

async function startServer() {
  try {
    await client.connect();

    console.log("MongoDB Connected Successfully!");

    const database = client.db("bechedaw");

    const listingsCollection = database.collection("listings");
    const reviewsCollection = database.collection("reviews");
    const sellerApplicationsCollection =
      database.collection("sellerApplications");
    const usersCollection = database.collection("user");
    const ordersCollection = database.collection("orders");

    // Home Route
    app.get("/", (req, res) => {
      res.send("Bechedaw Server is Running!");
    });

    // Get Seller Dashboard Statistics (Approved Seller Only)
    app.get("/api/seller/dashboard", async (req, res) => {
      try {
        const session = await auth.api.getSession({
          headers: fromNodeHeaders(req.headers),
        });

        if (!session) {
          return res.status(401).json({
            message: "Please login first.",
          });
        }

        if (
          session.user.role !== "seller" ||
          session.user.sellerStatus !== "approved"
        ) {
          return res.status(403).json({
            message: "Approved seller access required.",
          });
        }

        const sellerId = session.user.id;
        const sellerIds = [sellerId];

        if (ObjectId.isValid(sellerId)) {
          sellerIds.push(new ObjectId(sellerId));
        }

        const listingQuery = {
          sellerId: { $in: sellerIds },
        };

        const orderQuery = {
          sellerId: { $in: sellerIds },
        };

        const [
          totalListings,
          pendingListings,
          approvedListings,
          totalOrders,
        ] = await Promise.all([
          listingsCollection.countDocuments(listingQuery),
          listingsCollection.countDocuments({
            ...listingQuery,
            status: "pending",
          }),
          listingsCollection.countDocuments({
            ...listingQuery,
            status: "approved",
          }),
          ordersCollection.countDocuments(orderQuery),
        ]);

        res.status(200).json({
          totalListings,
          pendingListings,
          approvedListings,
          totalOrders,
        });
      } catch (error) {
        console.error("Seller Dashboard Error:", error);

        res.status(500).json({
          message: "Failed to load seller dashboard.",
        });
      }
    });

    // Get Seller's Own Listings (Approved Seller Only)
    app.get("/api/seller/listings", async (req, res) => {
      try {
        const session = await auth.api.getSession({
          headers: fromNodeHeaders(req.headers),
        });

        if (!session) {
          return res.status(401).json({
            message: "Please login first.",
          });
        }

        if (
          session.user.role !== "seller" ||
          session.user.sellerStatus !== "approved"
        ) {
          return res.status(403).json({
            message: "Approved seller access required.",
          });
        }

        const sellerId = session.user.id;
        const sellerIds = [sellerId];

        if (ObjectId.isValid(sellerId)) {
          sellerIds.push(new ObjectId(sellerId));
        }

        const listings = await listingsCollection
          .find({
            sellerId: { $in: sellerIds },
          })
          .sort({ createdAt: -1 })
          .toArray();

        res.status(200).json(listings);
      } catch (error) {
        console.error("Get Seller Listings Error:", error);

        res.status(500).json({
          message: "Failed to fetch seller listings.",
        });
      }
    });

    // Get Buyer's Orders
app.get("/api/user/orders", async (req, res) => {
  try {
    const session = await auth.api.getSession({
      headers: fromNodeHeaders(req.headers),
    });

    if (!session) {
      return res.status(401).json({
        message: "Please login first.",
      });
    }

    if (session.user.role !== "user") {
      return res.status(403).json({
        message: "Buyer access required.",
      });
    }

    const buyerId = session.user.id;
    const buyerIds = [buyerId];

    if (ObjectId.isValid(buyerId)) {
      buyerIds.push(new ObjectId(buyerId));
    }

    const orders = await ordersCollection
      .find({ buyerId: { $in: buyerIds } })
      .sort({ createdAt: -1 })
      .toArray();

    const ordersWithListings = await Promise.all(
      orders.map(async (order) => {
        let listing = null;

        if (order.listingId) {
          const listingId = order.listingId.toString();

          listing = await listingsCollection.findOne(
            ObjectId.isValid(listingId)
              ? { _id: new ObjectId(listingId) }
              : { _id: listingId }
          );
        }

        return {
          ...order,
          listingTitle: listing?.title || "Product",
          listingImage: listing?.images?.[0] || "",
        };
      })
    );

    res.status(200).json(ordersWithListings);
  } catch (error) {
    console.error("Buyer Orders Error:", error);

    res.status(500).json({
      message: "Failed to load orders.",
    });
  }
});

// Get User Profile
app.get("/api/user/profile", async (req, res) => {
  try {
    const session = await auth.api.getSession({
      headers: fromNodeHeaders(req.headers),
    });

    if (!session) {
      return res.status(401).json({ message: "Please login first." });
    }

    const userId = session.user.id;

    const user = await usersCollection.findOne(
      ObjectId.isValid(userId)
        ? { _id: new ObjectId(userId) }
        : { _id: userId },
      {
        projection: {
          name: 1,
          email: 1,
          image: 1,
          phone: 1,
          address: 1,
          role: 1,
        },
      }
    );

    if (!user) {
      return res.status(404).json({ message: "User not found." });
    }

    res.status(200).json(user);
  } catch (error) {
    console.error("Get User Profile Error:", error);
    res.status(500).json({ message: "Failed to load profile." });
  }
});

// Update User Profile
app.patch("/api/user/profile", async (req, res) => {
  try {
    const session = await auth.api.getSession({
      headers: fromNodeHeaders(req.headers),
    });

    if (!session) {
      return res.status(401).json({ message: "Please login first." });
    }

    const { name, image, phone, address } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ message: "Name is required." });
    }

    const userId = session.user.id;

    const updateData = {
      name: name.trim(),
      image: image?.trim() || "",
      phone: phone?.trim() || "",
      address: address?.trim() || "",
      updatedAt: new Date(),
    };

    const result = await usersCollection.updateOne(
      ObjectId.isValid(userId)
        ? { _id: new ObjectId(userId) }
        : { _id: userId },
      { $set: updateData }
    );

    if (!result.matchedCount) {
      return res.status(404).json({ message: "User not found." });
    }

    res.status(200).json({
      message: "Profile updated successfully.",
    });
  } catch (error) {
    console.error("Update User Profile Error:", error);
    res.status(500).json({ message: "Failed to update profile." });
  }
});

    // Get Buyer Dashboard Statistics (Buyer Only)
    app.get("/api/user/dashboard", async (req, res) => {
      try {
        const session = await auth.api.getSession({
          headers: fromNodeHeaders(req.headers),
        });

        if (!session) {
          return res.status(401).json({
            message: "Please login first.",
          });
        }

        if (session.user.role !== "user") {
          return res.status(403).json({
            message: "Buyer access required.",
          });
        }

        const buyerId = session.user.id;
        const buyerIds = [buyerId];

        if (ObjectId.isValid(buyerId)) {
          buyerIds.push(new ObjectId(buyerId));
        }

        const orderQuery = {
          buyerId: { $in: buyerIds },
        };

        const [totalOrders, activeOrders, user] = await Promise.all([
          ordersCollection.countDocuments(orderQuery),

          ordersCollection.countDocuments({
            ...orderQuery,
            status: { $in: ["pending", "confirmed", "shipped"] },
          }),

          usersCollection.findOne(
            ObjectId.isValid(buyerId)
              ? { _id: new ObjectId(buyerId) }
              : { _id: buyerId }
          ),
        ]);

        res.status(200).json({
          totalOrders,
          activeOrders,
          wishlistCount: user?.wishlist?.length || 0,
        });
      } catch (error) {
        console.error("Buyer Dashboard Error:", error);

        res.status(500).json({
          message: "Failed to load buyer dashboard.",
        });
      }
    });

    // Get Seller Applications (Admin Only)
    app.get("/api/admin/seller-applications", async (req, res) => {
      try {
        const session = await auth.api.getSession({
          headers: fromNodeHeaders(req.headers),
        });

        if (!session) {
          return res.status(401).json({
            message: "Please login first.",
          });
        }

        if (session.user.role !== "admin") {
          return res.status(403).json({
            message: "Admin access required.",
          });
        }

        const applications = await sellerApplicationsCollection
          .find({ status: "pending" })
          .sort({ createdAt: -1 })
          .toArray();

        res.status(200).json(applications);
      } catch (error) {
        console.error("Get Seller Applications Error:", error);

        res.status(500).json({
          message: "Failed to fetch seller applications.",
        });
      }
    });

    // Approve Seller Application (Admin Only)
    app.patch(
      "/api/admin/seller-applications/:id/approve",
      async (req, res) => {
        try {
          const session = await auth.api.getSession({
            headers: fromNodeHeaders(req.headers),
          });

          if (!session) {
            return res.status(401).json({
              message: "Please login first.",
            });
          }

          if (session.user.role !== "admin") {
            return res.status(403).json({
              message: "Admin access required.",
            });
          }

          const { id } = req.params;

          if (!ObjectId.isValid(id)) {
            return res.status(400).json({
              message: "Invalid application ID.",
            });
          }

          const application =
            await sellerApplicationsCollection.findOne({
              _id: new ObjectId(id),
              status: "pending",
            });

          if (!application) {
            return res.status(404).json({
              message: "Pending application not found.",
            });
          }

          const user = await usersCollection.findOne({
            _id: new ObjectId(application.userId),
          });

          if (!user) {
            return res.status(404).json({
              message: "Applicant user not found.",
            });
          }

          await usersCollection.updateOne(
            { _id: new ObjectId(application.userId) },
            {
              $set: {
                role: "seller",
                sellerStatus: "approved",
                businessName: application.businessName,
                businessDescription: application.businessDescription,
              },
            }
          );

          await sellerApplicationsCollection.updateOne(
            {
              _id: new ObjectId(id),
              status: "pending",
            },
            {
              $set: {
                status: "approved",
                reviewedBy: session.user.id,
                reviewedAt: new Date(),
              },
            }
          );

          res.status(200).json({
            message: "Seller application approved successfully.",
          });
        } catch (error) {
          console.error("Approve Seller Application Error:", error);

          res.status(500).json({
            message: "Failed to approve seller application.",
          });
        }
      }
    );

    // Reject Seller Application (Admin Only)
    app.patch(
      "/api/admin/seller-applications/:id/reject",
      async (req, res) => {
        try {
          const session = await auth.api.getSession({
            headers: fromNodeHeaders(req.headers),
          });

          if (!session) {
            return res.status(401).json({
              message: "Please login first.",
            });
          }

          if (session.user.role !== "admin") {
            return res.status(403).json({
              message: "Admin access required.",
            });
          }

          const { id } = req.params;

          if (!ObjectId.isValid(id)) {
            return res.status(400).json({
              message: "Invalid application ID.",
            });
          }

          const result = await sellerApplicationsCollection.updateOne(
            {
              _id: new ObjectId(id),
              status: "pending",
            },
            {
              $set: {
                status: "rejected",
                reviewedBy: session.user.id,
                reviewedAt: new Date(),
              },
            }
          );

          if (result.matchedCount === 0) {
            return res.status(404).json({
              message: "Pending application not found.",
            });
          }

          res.status(200).json({
            message: "Seller application rejected successfully.",
          });
        } catch (error) {
          console.error("Reject Seller Application Error:", error);

          res.status(500).json({
            message: "Failed to reject seller application.",
          });
        }
      }
    );

    // Get Pending Listings (Admin Only)
    app.get("/api/admin/listings", async (req, res) => {
      try {
        const session = await auth.api.getSession({
          headers: fromNodeHeaders(req.headers),
        });

        if (!session) {
          return res.status(401).json({
            message: "Please login first.",
          });
        }

        if (session.user.role !== "admin") {
          return res.status(403).json({
            message: "Admin access required.",
          });
        }

        const pendingListings = await listingsCollection
          .find({ status: "pending" })
          .sort({ createdAt: -1 })
          .toArray();

        res.status(200).json(pendingListings);
      } catch (error) {
        console.error("Get Pending Listings Error:", error);

        res.status(500).json({
          message: "Failed to fetch pending listings.",
        });
      }
    });

    // Approve Listing (Admin Only)
    app.patch("/api/admin/listings/:id/approve", async (req, res) => {
      try {
        const session = await auth.api.getSession({
          headers: fromNodeHeaders(req.headers),
        });

        if (!session) {
          return res.status(401).json({
            message: "Please login first.",
          });
        }

        if (session.user.role !== "admin") {
          return res.status(403).json({
            message: "Admin access required.",
          });
        }

        const { id } = req.params;

        if (!ObjectId.isValid(id)) {
          return res.status(400).json({
            message: "Invalid listing ID.",
          });
        }

        const result = await listingsCollection.updateOne(
          {
            _id: new ObjectId(id),
            status: "pending",
          },
          {
            $set: {
              status: "approved",
              reviewedBy: session.user.id,
              reviewedAt: new Date(),
              updatedAt: new Date(),
            },
          }
        );

        if (result.matchedCount === 0) {
          return res.status(404).json({
            message: "Pending listing not found.",
          });
        }

        res.status(200).json({
          message: "Listing approved successfully.",
        });
      } catch (error) {
        console.error("Approve Listing Error:", error);

        res.status(500).json({
          message: "Failed to approve listing.",
        });
      }
    });

    // Reject Listing (Admin Only)
    app.patch("/api/admin/listings/:id/reject", async (req, res) => {
      try {
        const session = await auth.api.getSession({
          headers: fromNodeHeaders(req.headers),
        });

        if (!session) {
          return res.status(401).json({
            message: "Please login first.",
          });
        }

        if (session.user.role !== "admin") {
          return res.status(403).json({
            message: "Admin access required.",
          });
        }

        const { id } = req.params;

        if (!ObjectId.isValid(id)) {
          return res.status(400).json({
            message: "Invalid listing ID.",
          });
        }

        const result = await listingsCollection.updateOne(
          {
            _id: new ObjectId(id),
            status: "pending",
          },
          {
            $set: {
              status: "rejected",
              reviewedBy: session.user.id,
              reviewedAt: new Date(),
              updatedAt: new Date(),
            },
          }
        );

        if (result.matchedCount === 0) {
          return res.status(404).json({
            message: "Pending listing not found.",
          });
        }

        res.status(200).json({
          message: "Listing rejected successfully.",
        });
      } catch (error) {
        console.error("Reject Listing Error:", error);

        res.status(500).json({
          message: "Failed to reject listing.",
        });
      }
    });

    // Submit New Listing (Approved Seller Only)
    app.post("/api/listings", async (req, res) => {
      try {
        const session = await auth.api.getSession({
          headers: fromNodeHeaders(req.headers),
        });

        if (!session) {
          return res.status(401).json({
            message: "Please login first.",
          });
        }

        if (
          session.user.role !== "seller" ||
          session.user.sellerStatus !== "approved"
        ) {
          return res.status(403).json({
            message: "Only approved sellers can submit listings.",
          });
        }

        const {
          title,
          description,
          price,
          category,
          condition,
          location,
          image,
        } = req.body;

        if (
          typeof title !== "string" ||
          !title.trim() ||
          typeof description !== "string" ||
          !description.trim() ||
          !Number.isFinite(Number(price)) ||
          Number(price) <= 0 ||
          typeof category !== "string" ||
          !category.trim() ||
          typeof location !== "string" ||
          !location.trim() ||
          typeof image !== "string" ||
          !image.trim()
        ) {
          return res.status(400).json({
            message: "Please provide all required listing information.",
          });
        }

        const allowedConditions = [
          "new",
          "like-new",
          "used",
          "refurbished",
        ];

        if (!allowedConditions.includes(condition)) {
          return res.status(400).json({
            message: "Invalid product condition.",
          });
        }

        let imageUrl;

        try {
          imageUrl = new URL(image);
        } catch {
          return res.status(400).json({
            message: "Please provide a valid image URL.",
          });
        }

        if (!["http:", "https:"].includes(imageUrl.protocol)) {
          return res.status(400).json({
            message: "Invalid image URL.",
          });
        }

        const newListing = {
          title: title.trim(),
          description: description.trim(),
          price: Number(price),
          category: category.trim(),
          condition,
          location: location.trim(),
          images: [image.trim()],
          sellerId: session.user.id,
          status: "pending",
          isFeatured: false,
          views: 0,
          createdAt: new Date(),
          updatedAt: new Date(),
        };

        const result = await listingsCollection.insertOne(newListing);

        res.status(201).json({
          message:
            "Listing submitted successfully. Waiting for admin approval.",
          listingId: result.insertedId,
        });
      } catch (error) {
        console.error("Submit Listing Error:", error);

        res.status(500).json({
          message: "Failed to submit listing.",
        });
      }
    });

    // Get Approved Listings with Search, Filters, Sorting and Pagination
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
          page = "1",
          limit = "6",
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

        const sortOptions = {
          "price-asc": { price: 1 },
          "price-desc": { price: -1 },
          newest: { _id: -1 },
        };

        const sortQuery = sortOptions[sort] || { _id: -1 };

        const currentPage = Math.max(1, Number(page) || 1);
        const itemsPerPage = Math.max(1, Number(limit) || 6);

        const totalListings =
          await listingsCollection.countDocuments(query);

        const listings = await listingsCollection
          .find(query)
          .sort(sortQuery)
          .skip((currentPage - 1) * itemsPerPage)
          .limit(itemsPerPage)
          .toArray();

        res.status(200).json({
          listings,
          currentPage,
          totalPages: Math.ceil(totalListings / itemsPerPage),
          totalListings,
        });
      } catch (error) {
        console.error("Failed to fetch listings:", error);

        res.status(500).json({
          message: "Failed to fetch listings",
        });
      }
    });

    // Get Single Listing Details
    app.get("/api/listings/:id", async (req, res) => {
      try {
        const { id } = req.params;

        if (!ObjectId.isValid(id)) {
          return res.status(400).json({
            message: "Invalid listing ID",
          });
        }

        const listing = await listingsCollection.findOne({
          _id: new ObjectId(id),
          status: "approved",
        });

        if (!listing) {
          return res.status(404).json({
            message: "Listing not found",
          });
        }

        res.status(200).json(listing);
      } catch (error) {
        console.error("Failed to fetch listing:", error);

        res.status(500).json({
          message: "Failed to fetch listing",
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

    // Submit Seller Application
    app.post("/api/seller-applications", async (req, res) => {
      try {
        const session = await auth.api.getSession({
          headers: fromNodeHeaders(req.headers),
        });

        if (!session) {
          return res.status(401).json({
            message: "Please login first.",
          });
        }

        const user = session.user;

        if (user.role !== "user") {
          return res.status(403).json({
            message: "Only buyer accounts can apply to become sellers.",
          });
        }

        const {
          businessName,
          businessDescription,
          nidOrDocument,
        } = req.body;

        if (
          typeof businessName !== "string" ||
          !businessName.trim() ||
          typeof businessDescription !== "string" ||
          !businessDescription.trim() ||
          typeof nidOrDocument !== "string" ||
          !nidOrDocument.trim()
        ) {
          return res.status(400).json({
            message: "Please provide all required information.",
          });
        }

        let documentUrl;

        try {
          documentUrl = new URL(nidOrDocument);
        } catch {
          return res.status(400).json({
            message: "Please provide a valid document URL.",
          });
        }

        if (!["http:", "https:"].includes(documentUrl.protocol)) {
          return res.status(400).json({
            message: "Invalid document URL.",
          });
        }

        const existingApplication =
          await sellerApplicationsCollection.findOne({
            userId: user.id,
            status: { $in: ["pending", "approved"] },
          });

        if (existingApplication) {
          return res.status(409).json({
            message:
              "You already have a pending or approved application.",
          });
        }

        const application = {
          userId: user.id,
          businessName: businessName.trim(),
          businessDescription: businessDescription.trim(),
          nidOrDocument: nidOrDocument.trim(),
          status: "pending",
          reviewedBy: null,
          reviewedAt: null,
          createdAt: new Date(),
        };

        await sellerApplicationsCollection.insertOne(application);

        res.status(201).json({
          message: "Seller application submitted successfully.",
        });
      } catch (error) {
        console.error("Failed to submit seller application:", error);

        res.status(500).json({
          message: "Failed to submit seller application.",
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
