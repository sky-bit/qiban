import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import AdminPage from "./pages/AdminPage";
import AdminServicePage from "./pages/AdminServicePage";
import BackofficeLoginPage from "./pages/BackofficeLoginPage";
import CompanyDashboardPage from "./pages/CompanyDashboardPage";
import ClientWorkspacePage from "./pages/ClientWorkspacePage";
import ContractAnalysisPage from "./pages/ContractAnalysisPage";
import EmployeeManagementPage from "./pages/EmployeeManagementPage";
import MobileDashboardPage from "./pages/MobileDashboardPage";
import MobileContractResultsPage from "./pages/MobileContractResultsPage";
import MobileEmployeeResultsPage from "./pages/MobileEmployeeResultsPage";
import MobileTaxHistoryPage from "./pages/MobileTaxHistoryPage";
import TaxHistoryPage from "./pages/TaxHistoryPage";
import LoanAssessmentPage from "./pages/LoanAssessmentPage";
import LoanAssessmentAdminPage from "./pages/LoanAssessmentAdminPage";
import TaxServiceAdminPage from "./pages/TaxServiceAdminPage";
import { ThemeProvider } from "./contexts/ThemeContext";
import Home from "./pages/Home";

function Router() {
  // make sure to consider if you need authentication for certain routes
  return (
    <Switch>
      <Route path={"/"} component={Home} />
      <Route path={"/admin"} component={AdminPage} />
      <Route path={"/admin/companies"} component={AdminPage} />
      <Route path={"/admin/tax-services"} component={TaxServiceAdminPage} />
      <Route path={"/admin/agencies"} component={AdminPage} />
      <Route path={"/admin/services"} component={AdminServicePage} />
      <Route path={"/admin/loan-assessments"} component={LoanAssessmentAdminPage} />
      <Route path={"/backoffice/login"} component={BackofficeLoginPage} />
      <Route path={"/companies/:companyId"} component={CompanyDashboardPage} />
      <Route path={"/workspace"} component={ClientWorkspacePage} />
      <Route path={"/companies/:companyId/tax-history"} component={TaxHistoryPage} />
      <Route path={"/companies/:companyId/loan-assessment"} component={LoanAssessmentPage} />
      <Route path={"/contracts"} component={ContractAnalysisPage} />
      <Route path={"/employees"} component={EmployeeManagementPage} />
      <Route path={"/m"} component={MobileDashboardPage} />
      <Route path={"/m/tax-history"} component={MobileTaxHistoryPage} />
      <Route path={"/m/contracts"} component={MobileContractResultsPage} />
      <Route path={"/m/employees"} component={MobileEmployeeResultsPage} />
      <Route path={"/404"} component={NotFound} />
      {/* Final fallback route */}
      <Route component={NotFound} />
    </Switch>
  );
}

// NOTE: About Theme
// - First choose a default theme according to your design style (dark or light bg), than change color palette in index.css
//   to keep consistent foreground/background color across components
// - If you want to make theme switchable, pass `switchable` ThemeProvider and use `useTheme` hook

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider
        defaultTheme="light"
        // switchable
      >
        <TooltipProvider>
          <Toaster />
          <Router />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
