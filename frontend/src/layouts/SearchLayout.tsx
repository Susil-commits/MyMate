import React from "react";
import { useAuth } from "../context/AuthContext";
import UserLayout from "./UserLayout";
import DriverLayout from "./DriverLayout";
import AdminLayout from "./AdminLayout";
import GuestLayout from "./GuestLayout";

export default function SearchLayout(): React.ReactElement {
  const { user, role } = useAuth();

  if (user) {
    if (role === "admin") return <AdminLayout />;
    if (role === "driver") return <DriverLayout />;
    return <UserLayout />;
  }

  return <GuestLayout />;
}
