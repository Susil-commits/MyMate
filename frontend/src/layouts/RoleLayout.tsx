import React from "react";
import { useAuth } from "../context/AuthContext";
import UserLayout from "./UserLayout";
import DriverLayout from "./DriverLayout";
import AdminLayout from "./AdminLayout";

export default function RoleLayout(): React.ReactElement {
  const { role } = useAuth();
  if (role === "admin") return <AdminLayout />;
  if (role === "driver") return <DriverLayout />;
  return <UserLayout />;
}
