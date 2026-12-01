"""User-facing explanations of the checks applied by rules.py."""

from typing import NamedTuple


class Explanation(NamedTuple):
    method: str
    incomplete: str


EXPLANATIONS = {
    "ID-01": Explanation(
        "Se normalizan mayúsculas, espacios, guiones tipográficos y paréntesis. "
        "Se espera SONDAJE-SIGLA-secuencia. UCS y CE usan UCS, TI admite TI/TR, TX admite TX/TRX y CD/PF conservan su sigla.",
        "Falta el sondaje, el código de muestra o el tipo de ensayo. Si el tipo está presente pero es desconocido, se emite alerta.",
    ),
    "ID-02": Explanation(
        "El año debe ser un entero entre 1000 y 9999 y el nombre del laboratorio debe estar presente. "
        "Los dos datos identifican el contexto al agrupar etapas.",
        "El año o el laboratorio está vacío. Un año presente con formato inválido y laboratorio informado genera alerta.",
    ),
    "ID-03": Explanation(
        "Ferrobamba admite FERRO, FERROBAMBA y FRBB. Chalcobamba admite CHALCO, CHALCOBAMBA y CHABB. "
        "Una fila vacía genera advertencia si el resto confirma el proyecto. Un valor incompatible o desconocido bloquea la carga.",
        "Si no hay ninguna fila que confirme el proyecto, la carga se rechaza.",
    ),
    "DAT-01": Explanation(
        "Comprueba Desde, Hasta, Longitud y los campos de medición evaluados para el tipo de ensayo. "
        "Admite números finitos con punto o coma decimal. Los textos no numéricos y errores de Excel generan alerta.",
        "Las celdas vacías o con solo un guion se tratan como ausentes. Cada control decide si puede evaluarse con los datos restantes.",
    ),
    "LIT-01": Explanation(
        "Compara Lito 1, Lito 2 y Lito 3 en ese orden con el catálogo del proyecto. "
        "Se aceptan las alternativas explícitas. Un patrón ambiguo genera advertencia y una combinación fuera de catálogo, alerta.",
        "Falta un nivel. El guion y NR se consideran códigos distintos de una celda vacía. El Factor K queda fuera del control.",
    ),
    "INT-01": Explanation(
        "Desde y Hasta se leen en metros. Desde debe ser mayor o igual a cero y Hasta debe ser estrictamente mayor que Desde.",
        "Falta un extremo o alguno no es numérico.",
    ),
    "INT-02": Explanation(
        "Longitud calculada (m) = Hasta − Desde. Pasa si |longitud registrada − longitud calculada| ≤ 0,01 m.",
        "Falta la longitud o un extremo válido, o la diferencia Hasta − Desde es menor o igual a cero.",
    ),
    "UCS-01": Explanation(
        "Para UCS y CE, 4 ≤ diámetro del testigo (cm) ≤ 8. Los límites se incluyen.",
        "El diámetro está ausente o no se puede interpretar como número.",
    ),
    "UCS-02": Explanation(
        "Para UCS y CE, 1 ≤ resistencia a compresión registrada (MPa) ≤ 350. Los límites se incluyen.",
        "La resistencia está ausente o no se puede interpretar como número.",
    ),
    "UCS-03": Explanation(
        "Área (cm²) = π × d² / 4. UCS calculada (MPa) = 10 × P (kN) / área (cm²). "
        "Pasa si |UCS registrada − UCS calculada| ≤ 0,025 × UCS calculada. Carga y diámetro deben ser positivos.",
        "Falta un valor numérico de diámetro, carga de rotura o resistencia registrada.",
    ),
    "CE-01": Explanation(
        "En constantes elásticas, 1 ≤ E (módulo de Young en GPa) ≤ 120.",
        "El módulo de Young está ausente o no es numérico.",
    ),
    "CE-02": Explanation(
        "En constantes elásticas, 0,05 ≤ ν ≤ 0,45. Si ν supera 0,50, se indica expresamente en el hallazgo.",
        "La relación de Poisson está ausente o no es numérica.",
    ),
    "CE-03": Explanation(
        "Índice E/UCS = [E (GPa) × 1000] / UCS (MPa). El resultado es adimensional y debe estar entre 100 y 1000.",
        "Falta E o la UCS numérica es ausente, cero o negativa.",
    ),
    "CE-04": Explanation(
        "Una fila clasificada como UCS con E y ν numéricos genera advertencia para revisar si corresponde a constantes elásticas.",
        "Si falta un dato numérico, no se emite esta advertencia. DAT-01 registra entradas no numéricas cuando corresponde.",
    ),
    "TI-01": Explanation(
        "La resistencia promedio de tracción indirecta debe estar entre 0,5 y 30 MPa, inclusive.",
        "La resistencia en MPa está ausente o no es numérica.",
    ),
    "TI-02": Explanation(
        "Resistencia calculada (kg/cm²) = resistencia registrada (MPa) × 10,197. "
        "Se admite una diferencia absoluta de hasta 0,01 kg/cm² respecto al valor registrado.",
        "Falta alguna de las dos resistencias numéricas.",
    ),
    "CD-01": Explanation(
        "Esfuerzo normal esperado (MPa) = esfuerzo normal (kPa) / 1000. "
        "Se admite una diferencia absoluta de hasta 0,01 MPa respecto al valor registrado.",
        "Falta uno de los dos esfuerzos normales numéricos.",
    ),
    "CD-02": Explanation(
        "Esfuerzo de corte esperado (MPa) = esfuerzo de corte (kPa) / 1000. "
        "Se admite una diferencia absoluta de hasta 0,01 MPa respecto al valor registrado.",
        "Falta uno de los dos esfuerzos de corte numéricos.",
    ),
    "CD-03": Explanation(
        "El área de ensayo de corte directo debe estar entre 10 y 80 cm², inclusive.",
        "El área está ausente o no es numérica.",
    ),
    "CD-04": Explanation(
        "El ángulo de fricción φ registrado debe estar entre 15° y 60°, inclusive.",
        "El ángulo está ausente o no es numérico.",
    ),
    "CD-05": Explanation(
        "τ debe ser estrictamente mayor que cero. Se usa el esfuerzo de corte en MPa o, si falta, kPa / 1000.",
        "No hay esfuerzo de corte numérico en ninguna de las dos unidades.",
    ),
    "CD-06": Explanation(
        "Para un mismo ensayo, cada σn debe ser estrictamente mayor que el anterior según las filas del Excel. "
        "Se usa MPa o, si falta, kPa / 1000.",
        "Hay menos de dos etapas o faltan esfuerzos normales y los disponibles todavía no muestran una infracción.",
    ),
    "CD-07": Explanation(
        "Para cada magnitud (área en cm², cohesión en MPa y φ en grados), el máximo menos el mínimo entre etapas debe ser ≤ 0,01.",
        "Hay menos de dos etapas o faltan parámetros y los valores disponibles todavía no muestran una infracción.",
    ),
    "CD-08": Explanation(
        "Regresión lineal de τ sobre σn, ambas en MPa. Pendiente m = cov(σn, τ) / var(σn). c = promedio(τ) − m × promedio(σn). φ = atan(m) × 180/π y R² = correlación². "
        "Se exige R² ≥ 0,95 y diferencias de c ≤ 0,015 MPa y φ ≤ 0,5° frente al ajuste en todas las etapas.",
        "Hay menos de dos etapas, falta un esfuerzo, τ no es positivo o no hay variación para el ajuste. "
        "Si el ajuste es válido, pueden quedar parámetros faltantes sin infracción demostrada.",
    ),
    "CD-09": Explanation(
        "Con exactamente dos etapas utilizables y ajuste válido, se emite advertencia: R² puede ser 1 por construcción.",
        "No se obtuvo un ajuste utilizable.",
    ),
    "TX-01": Explanation(
        "La carga de confinamiento σ3 debe ser no negativa y el esfuerzo máximo σ1 debe ser estrictamente mayor que σ3. "
        "Ambos se leen en MPa.",
        "Falta uno de los dos esfuerzos numéricos.",
    ),
    "TX-02": Explanation(
        "El parámetro mi de triaxial debe estar entre 1 y 40, inclusive.",
        "mi está ausente o no es numérico.",
    ),
    "TX-03": Explanation(
        "Se cuentan los valores diferentes de σ3 entre las etapas con 0 ≤ σ3 < σ1. "
        "Dos o más confinamientos válidos cumplen el control.",
        "Si hay menos de dos confinamientos válidos y alguna etapa tiene esfuerzos inutilizables, queda no evaluable. "
        "También aplica a agrupaciones ambiguas.",
    ),
    "TX-04": Explanation(
        "Se ordenan los esfuerzos válidos por σ3. Si cambia el confinamiento, el menor σ1 del nivel mayor debe superar "
        "al mayor σ1 del nivel anterior. No se exige un orden interno entre etapas con igual σ3.",
        "Hay menos de dos confinamientos válidos, alguna etapa no es utilizable o la agrupación es ambigua. "
        "Una infracción visible con datos parciales sí genera alerta.",
    ),
    "TX-05": Explanation(
        "La resistencia en MPa, mi, cohesión en MPa y φ en grados se contrastan entre etapas. "
        "Para cada magnitud, máximo − mínimo debe ser ≤ 0,01.",
        "Hay menos de dos etapas, la agrupación es ambigua o faltan parámetros y los disponibles no muestran una infracción.",
    ),
    "TX-06": Explanation(
        "TX y TRX se agrupan por sondaje, tipo, año, laboratorio y código base. "
        "Las etapas M01A/M01(B) se vinculan. Si coexiste M01 sin letra en el grupo, se emite advertencia y se omiten los controles conjuntos.",
        "Falta una identidad, año o laboratorio utilizables para armar el grupo.",
    ),
    "ROT-01": Explanation(
        "En Geomec se revisa UCS y TX con clases I, II, III, IV y V. En Ingeotest se revisa UCS, CE y TX "
        "con Matriz, Estructura o Matriz y estructura. Se admite la variante con «por».",
        "El dato de rotura está vacío o contiene solo un guion. Para laboratorios y tipos sin regla, el control no aplica.",
    ),
}
