import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./privacy.css";
import { DEFAULTS, loadSettings } from "../config";

function Privacy() {
  const [s, setS] = useState(DEFAULTS);
  useEffect(() => { loadSettings().then(setS); }, []);
  return (
    <main>
      <h1>Prywatność</h1>
      <p>Ta strona przekierowuje do sprzedaży biletów na trasę FAGATA – Cancel Tour 2027. Przy wejściu zapisujemy dane techniczne, żeby wykrywać ruch generowany przez boty i chronić się przed nadużyciami.</p>
      {(s.controller_name || s.controller_contact) && (
        <><h2>Administrator danych</h2><p>{s.controller_name}{s.controller_name && s.controller_contact && ", "}{s.controller_contact}</p></>
      )}
      <h2>Co zapisujemy</h2>
      <p>Adres IP i wynikające z niego przybliżone położenie oraz operatora, datę i godzinę, adres strony odsyłającej, informacje o przeglądarce, urządzeniu, ekranie, języku i strefie czasowej, techniczny skrót cech urządzenia oraz liczbę ruchów wskaźnika, dotknięć i naciśnięć klawiszy (bez ich treści).</p>
      <p>Nie używamy plików cookie i niczego nie zapisujemy na Twoim urządzeniu. Nie prosimy o dokładną lokalizację.</p>
      <h2>Po co i na jakiej podstawie</h2>
      <p>Prawnie uzasadniony interes (art. 6 ust. 1 lit. f RODO): bezpieczeństwo, wykrywanie nadużyć oraz ustalenie, dochodzenie i obrona roszczeń.</p>
      <h2>Komu i jak długo</h2>
      <p>Dane przechowuje Supabase (serwery w UE). Położenie i operatora adresu IP ustala usługa ip-api.com. W razie nadużyć dane możemy przekazać uprawnionym organom, sądom i pełnomocnikom. Wpisy usuwamy po 12 miesiącach.</p>
      <h2>Twoje prawa</h2>
      <p>Możesz żądać dostępu do danych, ich sprostowania, usunięcia lub ograniczenia przetwarzania, a także wnieść sprzeciw oraz skargę do Prezesa UODO.</p>
      <p><a href={s.target_url}>Przejdź do biletów</a></p>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<Privacy />);
