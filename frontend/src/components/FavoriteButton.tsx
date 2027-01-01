import { useState, useEffect, MouseEvent } from "react";
import { FaHeart, FaRegHeart } from "react-icons/fa";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import api from "../api/axios";
import toast from "react-hot-toast";

interface FavoriteButtonProps {
  driverId: string;
  variant?: "icon" | "pill";
}

export default function FavoriteButton({ driverId, variant = "icon" }: FavoriteButtonProps) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [fav, setFav] = useState(false);
  const [loading, setLoading] = useState(true);
  const [toggling, setToggling] = useState(false);

  useEffect(() => {
    if (!user) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setFav(false);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    api
      .get(`/favorites/check/${driverId}`)
      .then(({ data }) => {
        if (active) setFav(Boolean(data.isFavorited));
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [driverId, user]);

  const toggle = async (e: MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!user) {
      toast("Please log in to save favorites", { icon: "🔒" });
      navigate("/user/login");
      return;
    }
    if (toggling || loading) return;
    setToggling(true);
    try {
      if (fav) {
        await api.delete(`/favorites/${driverId}`);
        setFav(false);
        toast.success("Removed from saved");
      } else {
        await api.post("/favorites", { driverId });
        setFav(true);
        toast.success("Saved to favorites");
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Something went wrong");
    } finally {
      setToggling(false);
    }
  };

  if (variant === "pill") {
    return (
      <button
        onClick={toggle}
        disabled={toggling || loading}
        className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold border transition-all duration-200 disabled:opacity-50 cursor-pointer ${
          fav
            ? "bg-red-50 border-red-200 text-red-600 hover:bg-red-100 dark:bg-red-950/50 dark:border-red-800/60 dark:text-red-400"
            : "bg-white border-gray-200 text-gray-600 hover:bg-gray-50 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-700"
        }`}
      >
        {fav ? <FaHeart className="w-4 h-4" /> : <FaRegHeart className="w-4 h-4" />}
        {fav ? "Saved" : "Save"}
      </button>
    );
  }

  return (
    <button
      onClick={toggle}
      disabled={toggling || loading}
      aria-label={fav ? "Remove from favorites" : "Add to favorites"}
      className="p-2.5 rounded-xl border border-gray-200 bg-white dark:bg-slate-800 dark:border-slate-700 transition-all duration-200 hover:bg-gray-50 dark:hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
    >
      {fav ? (
        <FaHeart className="w-5 h-5 text-red-500" />
      ) : (
        <FaRegHeart className="w-5 h-5 text-gray-400" />
      )}
    </button>
  );
}
