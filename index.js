import "dotenv/config";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { GraphQLError } from "graphql";
import { ApolloServer } from "@apollo/server";
import { startStandaloneServer } from "@apollo/server/standalone";
import { User } from "./models/User.js";
import { Profile } from "./models/Profile.js";
import { AccessLog } from "./models/AccessLog.js";

const typeDefs = `#graphql
  type Profile {
    firstName: String
    lastName: String
    phone: String
  }

  type User {
    id: ID!
    username: String!
    email: String!
    role: String!
    isActive: Boolean!
    deletedAt: String
    profile: Profile
  }

  type AuthPayload {
    token: String!
    user: User!
  }

  type Query {
    me: User!
    users: [User!]!
  }

  type Mutation {
    register(username: String!, email: String!, password: String!): AuthPayload!
    login(email: String!, password: String!): AuthPayload!
    updateMyProfile(firstName: String, lastName: String, phone: String): Profile!
    deactivateUser(userId: ID!): User!
  }
`;

const signToken = (user) =>
  jwt.sign(
    { userId: user._id.toString(), role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || "7d" }
  );

const requireAuth = (user) => {
  if (!user) {
    throw new GraphQLError("Not authenticated", {
      extensions: { code: "UNAUTHENTICATED" },
    });
  }
  return user;
};

const requireAdmin = (user) => {
  requireAuth(user);
  if (user.role !== "ADMIN") {
    throw new GraphQLError("Admin access required", {
      extensions: { code: "FORBIDDEN" },
    });
  }
  return user;
};

const resolvers = {
  User: {
    profile: async (parent) => await Profile.findOne({ userId: parent._id }),
  },
  Query: {
    me: async (_, __, { user }) => requireAuth(user),
    users: async (_, __, { user }) => {
      requireAdmin(user);
      return await User.find();
    },
  },
  Mutation: {
    register: async (_, { username, email, password }) => {
      if (!password || password.length < 6) {
        throw new GraphQLError("La contraseña debe tener al menos 6 caracteres", {
          extensions: { code: "BAD_USER_INPUT" },
        });
      }
      const passwordHash = await bcrypt.hash(password, 10);
      const user = await User.create({ username, email, passwordHash });
      await Profile.create({ userId: user._id });
      const token = signToken(user);
      return { token, user };
    },

    login: async (_, { email, password }) => {
      const normalizedEmail = email.toLowerCase().trim();
      const user = await User.findOne({ email: normalizedEmail }).select("+passwordHash");

      if (!user) {
        await AccessLog.create({ email: normalizedEmail, status: "FAILED", reason: "Invalid credentials" });
        throw new GraphQLError("Invalid credentials", {
          extensions: { code: "UNAUTHENTICATED" },
        });
      }

      if (!user.isActive) {
        await AccessLog.create({ email: normalizedEmail, userId: user._id, status: "FAILED", reason: "User account is deactivated" });
        throw new GraphQLError("User account is deactivated", {
          extensions: { code: "FORBIDDEN" },
        });
      }

      const valid = await bcrypt.compare(password, user.passwordHash);
      if (!valid) {
        await AccessLog.create({ email: normalizedEmail, userId: user._id, status: "FAILED", reason: "Invalid credentials" });
        throw new GraphQLError("Invalid credentials", {
          extensions: { code: "UNAUTHENTICATED" },
        });
      }

      await AccessLog.create({ email: normalizedEmail, userId: user._id, status: "SUCCESS" });
      const token = signToken(user);
      return { token, user };
    },

    updateMyProfile: async (_, { firstName, lastName, phone }, { user }) => {
      requireAuth(user);
      const updates = {};
      if (firstName !== undefined) updates.firstName = firstName;
      if (lastName !== undefined) updates.lastName = lastName;
      if (phone !== undefined) updates.phone = phone;

      return await Profile.findOneAndUpdate(
        { userId: user._id },
        { $set: updates },
        { new: true, upsert: true }
      );
    },

    deactivateUser: async (_, { userId }, { user }) => {
      requireAdmin(user);
      return await User.findByIdAndUpdate(
        userId,
        { isActive: false, deletedAt: new Date() },
        { new: true }
      );
    },
  },
};

await mongoose.connect(process.env.MONGODB_URI);
console.log("Connected to MongoDB");

const server = new ApolloServer({ typeDefs, resolvers });
const { url } = await startStandaloneServer(server, {
  listen: { port: Number(process.env.PORT) || 4000 },
  context: async ({ req }) => {
    const authHeader = req.headers.authorization || "";
    if (!authHeader.startsWith("Bearer ")) return { user: null };
    try {
      const token = authHeader.slice(7);
      const payload = jwt.verify(token, process.env.JWT_SECRET);
      const user = await User.findById(payload.userId);
      if (!user || !user.isActive) return { user: null };
      return { user };
    } catch {
      return { user: null };
    }
  },
});
console.log(`GraphQL server ready at ${url}`);