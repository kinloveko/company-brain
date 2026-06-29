import { NavLink } from "react-router-dom";
import { GridIcon, AskIcon } from "./icons";

export function Sidebar() {
  return (
    <nav className="sidebar" aria-label="Main navigation">
      <NavLink
        to="/"
        end
        className={({ isActive }) =>
          `sidebar-link${isActive ? " sidebar-link--active" : ""}`
        }
      >
        <GridIcon />
        <span className="sidebar-label">Dashboard</span>
      </NavLink>
      <NavLink
        to="/ask"
        className={({ isActive }) =>
          `sidebar-link${isActive ? " sidebar-link--active" : ""}`
        }
      >
        <AskIcon />
        <span className="sidebar-label">Ask AI</span>
      </NavLink>
    </nav>
  );
}
