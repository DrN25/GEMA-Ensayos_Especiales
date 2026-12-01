# Reglas de verificación de Carga para Revisión

GEMA-Ensayos_Especiales, reglas v1 y catálogo litológico v1.

## Cómo usar el módulo

1. Abre **Control de Calidad → Carga para Revisión** y selecciona **Iniciar asistente de carga**.
2. Elige Ferrobamba o Chalcobamba y selecciona un Excel base de Ensayos Especiales con un solo proyecto. El límite es de 25 MiB y 25 000 registros.
3. Ejecuta la revisión y descarga el Excel de resultados. La descarga está disponible durante 20 minutos a partir de que termina el procesamiento.
4. En **Catálogo de errores**, busca el control y abre **Ver hallazgos**. En las hojas de detalle utiliza **Hoja origen**, **Fila Excel** y **Código de muestra** para encontrar cada registro en el archivo base.

El nombre del reporte incluye el proyecto, la fecha y hora de finalización en Perú y un identificador corto. Por ejemplo, `Revision_Ensayos_ferrobamba_2026-11-30_14-25-09_a1b2c3d4.xlsx`.

### Cómo se leen los resultados

| Estado | Significado |
|---|---|
| **Con hallazgos** | Se encontró al menos una alerta o advertencia para el control. |
| **Conforme** | Se evaluaron todos los casos aplicables al control y cumplieron el criterio. |
| **Evaluación parcial** | Los casos evaluados cumplieron y quedaron casos sin datos suficientes. |
| **No evaluable** | Hubo casos aplicables, pero faltaron datos para emitir un resultado. |
| **No aplica** | El libro no contiene casos a los que corresponda el control. |

- Una **alerta** señala un incumplimiento del criterio configurado. Una **advertencia** señala un dato o una interpretación que necesita revisión.
- **Evaluados** suma los casos conformes y los casos con alerta o advertencia. Los **no evaluables** se cuentan aparte.
- Un control por ensayo puede generar un solo hallazgo con varias filas de evidencia. Estas comparten el número de hallazgo. **Filas afectadas** cuenta filas de origen únicas.
- Para agrupar etapas se requiere identidad válida, año y laboratorio. El sistema conserva el código original y usa una versión normalizada para agrupar. Distingue UCS de constantes elásticas aunque sus códigos compartan la sigla UCS.
- Los cálculos usan los valores que el Excel tiene guardados. Si hay fórmulas de entrada, se usa su último valor guardado. Conviene comprobarlo en el archivo original antes de enviarlo. Las fórmulas descritas en esta guía y en el catálogo son criterios de revisión. El Excel de salida muestra el resultado del procesamiento.

## Controles aplicados


### Identificación

#### ID-01 · Código, sondaje y tipo

**Unidad de revisión.** Fila. **Si hay hallazgo.** Alerta.

Se normalizan mayúsculas, espacios, guiones tipográficos y paréntesis. Se espera SONDAJE-SIGLA-secuencia. UCS y CE usan UCS, TI admite TI/TR, TX admite TX/TRX y CD/PF conservan su sigla.

**Datos faltantes y excepciones.** Falta el sondaje, el código de muestra o el tipo de ensayo. Si el tipo está presente pero es desconocido, se emite alerta.

#### ID-02 · Año y laboratorio

**Unidad de revisión.** Fila. **Si hay hallazgo.** Alerta.

El año debe ser un entero entre 1000 y 9999 y el nombre del laboratorio debe estar presente. Los dos datos identifican el contexto al agrupar etapas.

**Datos faltantes y excepciones.** El año o el laboratorio está vacío. Un año presente con formato inválido y laboratorio informado genera alerta.

#### ID-03 · Proyecto por fila

**Unidad de revisión.** Fila. **Si hay hallazgo.** Advertencia.

Ferrobamba admite FERRO, FERROBAMBA y FRBB. Chalcobamba admite CHALCO, CHALCOBAMBA y CHABB. Una fila vacía genera advertencia si el resto confirma el proyecto. Un valor incompatible o desconocido bloquea la carga.

**Datos faltantes y excepciones.** Si no hay ninguna fila que confirme el proyecto, la carga se rechaza.

### Datos

#### DAT-01 · Valores numéricos

**Unidad de revisión.** Fila. **Si hay hallazgo.** Alerta.

Comprueba Desde, Hasta, Longitud y los campos de medición evaluados para el tipo de ensayo. Admite números finitos con punto o coma decimal. Los textos no numéricos y errores de Excel generan alerta.

**Datos faltantes y excepciones.** Las celdas vacías o con solo un guion se tratan como ausentes. Cada control decide si puede evaluarse con los datos restantes.

### Litología

#### LIT-01 · Combinación litológica

**Unidad de revisión.** Fila. **Si hay hallazgo.** Alerta o advertencia según la combinación.

Compara Lito 1, Lito 2 y Lito 3 en ese orden con el catálogo del proyecto. Se aceptan las alternativas explícitas. Un patrón ambiguo genera advertencia y una combinación fuera de catálogo, alerta.

**Datos faltantes y excepciones.** Falta un nivel. El guion y NR se consideran códigos distintos de una celda vacía. El Factor K queda fuera del control.

### Intervalos

#### INT-01 · Orden del intervalo

**Unidad de revisión.** Fila. **Si hay hallazgo.** Alerta.

Desde y Hasta se leen en metros. Desde debe ser mayor o igual a cero y Hasta debe ser estrictamente mayor que Desde.

**Datos faltantes y excepciones.** Falta un extremo o alguno no es numérico.

#### INT-02 · Longitud de muestra

**Unidad de revisión.** Fila. **Si hay hallazgo.** Alerta.

Longitud calculada (m) = Hasta − Desde. Pasa si |longitud registrada − longitud calculada| ≤ 0,01 m.

**Datos faltantes y excepciones.** Falta la longitud o un extremo válido, o la diferencia Hasta − Desde es menor o igual a cero.

### UCS / CE

#### UCS-01 · Diámetro del testigo

**Unidad de revisión.** Fila. **Si hay hallazgo.** Alerta.

Para UCS y CE, 4 ≤ diámetro del testigo (cm) ≤ 8. Los límites se incluyen.

**Datos faltantes y excepciones.** El diámetro está ausente o no se puede interpretar como número.

#### UCS-02 · Resistencia a la compresión

**Unidad de revisión.** Fila. **Si hay hallazgo.** Alerta.

Para UCS y CE, 1 ≤ resistencia a compresión registrada (MPa) ≤ 350. Los límites se incluyen.

**Datos faltantes y excepciones.** La resistencia está ausente o no se puede interpretar como número.

#### UCS-03 · Carga, área y UCS

**Unidad de revisión.** Fila. **Si hay hallazgo.** Alerta.

Área (cm²) = π × d² / 4. UCS calculada (MPa) = 10 × P (kN) / área (cm²). Pasa si |UCS registrada − UCS calculada| ≤ 0,025 × UCS calculada. Carga y diámetro deben ser positivos.

**Datos faltantes y excepciones.** Falta un valor numérico de diámetro, carga de rotura o resistencia registrada.

### Constantes elásticas

#### CE-01 · Módulo de Young

**Unidad de revisión.** Fila. **Si hay hallazgo.** Alerta.

En constantes elásticas, 1 ≤ E (módulo de Young en GPa) ≤ 120.

**Datos faltantes y excepciones.** El módulo de Young está ausente o no es numérico.

#### CE-02 · Relación de Poisson

**Unidad de revisión.** Fila. **Si hay hallazgo.** Alerta.

En constantes elásticas, 0,05 ≤ ν ≤ 0,45. Si ν supera 0,50, se indica expresamente en el hallazgo.

**Datos faltantes y excepciones.** La relación de Poisson está ausente o no es numérica.

#### CE-03 · Relación E/UCS

**Unidad de revisión.** Fila. **Si hay hallazgo.** Alerta.

Índice E/UCS = [E (GPa) × 1000] / UCS (MPa). El resultado es adimensional y debe estar entre 100 y 1000.

**Datos faltantes y excepciones.** Falta E o la UCS numérica es ausente, cero o negativa.

#### CE-04 · Clasificación UCS / CE

**Unidad de revisión.** Fila. **Si hay hallazgo.** Advertencia.

Una fila clasificada como UCS con E y ν numéricos genera advertencia para revisar si corresponde a constantes elásticas.

**Datos faltantes y excepciones.** Si falta un dato numérico, no se emite esta advertencia. DAT-01 registra entradas no numéricas cuando corresponde.

### Tracción indirecta

#### TI-01 · Resistencia a la tracción

**Unidad de revisión.** Fila. **Si hay hallazgo.** Alerta.

La resistencia promedio de tracción indirecta debe estar entre 0,5 y 30 MPa, inclusive.

**Datos faltantes y excepciones.** La resistencia en MPa está ausente o no es numérica.

#### TI-02 · Conversión de resistencia

**Unidad de revisión.** Fila. **Si hay hallazgo.** Alerta.

Resistencia calculada (kg/cm²) = resistencia registrada (MPa) × 10,197. Se admite una diferencia absoluta de hasta 0,01 kg/cm² respecto al valor registrado.

**Datos faltantes y excepciones.** Falta alguna de las dos resistencias numéricas.

### Corte directo

#### CD-01 · Conversión de esfuerzo normal

**Unidad de revisión.** Fila. **Si hay hallazgo.** Alerta.

Esfuerzo normal esperado (MPa) = esfuerzo normal (kPa) / 1000. Se admite una diferencia absoluta de hasta 0,01 MPa respecto al valor registrado.

**Datos faltantes y excepciones.** Falta uno de los dos esfuerzos normales numéricos.

#### CD-02 · Conversión de esfuerzo de corte

**Unidad de revisión.** Fila. **Si hay hallazgo.** Alerta.

Esfuerzo de corte esperado (MPa) = esfuerzo de corte (kPa) / 1000. Se admite una diferencia absoluta de hasta 0,01 MPa respecto al valor registrado.

**Datos faltantes y excepciones.** Falta uno de los dos esfuerzos de corte numéricos.

#### CD-03 · Área de corte

**Unidad de revisión.** Fila. **Si hay hallazgo.** Alerta.

El área de ensayo de corte directo debe estar entre 10 y 80 cm², inclusive.

**Datos faltantes y excepciones.** El área está ausente o no es numérica.

#### CD-04 · Ángulo de fricción

**Unidad de revisión.** Fila. **Si hay hallazgo.** Alerta.

El ángulo de fricción φ registrado debe estar entre 15° y 60°, inclusive.

**Datos faltantes y excepciones.** El ángulo está ausente o no es numérico.

#### CD-05 · Esfuerzo de corte positivo

**Unidad de revisión.** Fila. **Si hay hallazgo.** Alerta.

τ debe ser estrictamente mayor que cero. Se usa el esfuerzo de corte en MPa o, si falta, kPa / 1000.

**Datos faltantes y excepciones.** No hay esfuerzo de corte numérico en ninguna de las dos unidades.

#### CD-06 · Secuencia de esfuerzo normal

**Unidad de revisión.** Ensayo. **Si hay hallazgo.** Alerta.

Para un mismo ensayo, cada σn debe ser estrictamente mayor que el anterior según las filas del Excel. Se usa MPa o, si falta, kPa / 1000.

**Datos faltantes y excepciones.** Hay menos de dos etapas o faltan esfuerzos normales y los disponibles todavía no muestran una infracción.

#### CD-07 · Parámetros constantes

**Unidad de revisión.** Ensayo. **Si hay hallazgo.** Alerta.

Para cada magnitud (área en cm², cohesión en MPa y φ en grados), el máximo menos el mínimo entre etapas debe ser ≤ 0,01.

**Datos faltantes y excepciones.** Hay menos de dos etapas o faltan parámetros y los valores disponibles todavía no muestran una infracción.

#### CD-08 · Ajuste de corte directo

**Unidad de revisión.** Ensayo. **Si hay hallazgo.** Alerta.

Regresión lineal de τ sobre σn, ambas en MPa. Pendiente m = cov(σn, τ) / var(σn). c = promedio(τ) − m × promedio(σn). φ = atan(m) × 180/π y R² = correlación². Se exige R² ≥ 0,95 y diferencias de c ≤ 0,015 MPa y φ ≤ 0,5° frente al ajuste en todas las etapas.

**Datos faltantes y excepciones.** Hay menos de dos etapas, falta un esfuerzo, τ no es positivo o no hay variación para el ajuste. Si el ajuste es válido, pueden quedar parámetros faltantes sin infracción demostrada.

#### CD-09 · Ajuste con dos etapas

**Unidad de revisión.** Ensayo. **Si hay hallazgo.** Advertencia.

Con exactamente dos etapas utilizables y ajuste válido, se emite advertencia: R² puede ser 1 por construcción.

**Datos faltantes y excepciones.** No se obtuvo un ajuste utilizable.

### Compresión triaxial

#### TX-01 · Relación entre esfuerzos

**Unidad de revisión.** Fila. **Si hay hallazgo.** Alerta.

La carga de confinamiento σ3 debe ser no negativa y el esfuerzo máximo σ1 debe ser estrictamente mayor que σ3. Ambos se leen en MPa.

**Datos faltantes y excepciones.** Falta uno de los dos esfuerzos numéricos.

#### TX-02 · Rango de mi

**Unidad de revisión.** Fila. **Si hay hallazgo.** Alerta.

El parámetro mi de triaxial debe estar entre 1 y 40, inclusive.

**Datos faltantes y excepciones.** mi está ausente o no es numérico.

#### TX-03 · Confinamientos distintos

**Unidad de revisión.** Ensayo. **Si hay hallazgo.** Alerta.

Se cuentan los valores diferentes de σ3 entre las etapas con 0 ≤ σ3 < σ1. Dos o más confinamientos válidos cumplen el control.

**Datos faltantes y excepciones.** Si hay menos de dos confinamientos válidos y alguna etapa tiene esfuerzos inutilizables, queda no evaluable. También aplica a agrupaciones ambiguas.

#### TX-04 · Secuencia de esfuerzo máximo

**Unidad de revisión.** Ensayo. **Si hay hallazgo.** Alerta.

Se ordenan los esfuerzos válidos por σ3. Si cambia el confinamiento, el menor σ1 del nivel mayor debe superar al mayor σ1 del nivel anterior. No se exige un orden interno entre etapas con igual σ3.

**Datos faltantes y excepciones.** Hay menos de dos confinamientos válidos, alguna etapa no es utilizable o la agrupación es ambigua. Una infracción visible con datos parciales sí genera alerta.

#### TX-05 · Parámetros constantes

**Unidad de revisión.** Ensayo. **Si hay hallazgo.** Alerta.

La resistencia en MPa, mi, cohesión en MPa y φ en grados se contrastan entre etapas. Para cada magnitud, máximo − mínimo debe ser ≤ 0,01.

**Datos faltantes y excepciones.** Hay menos de dos etapas, la agrupación es ambigua o faltan parámetros y los disponibles no muestran una infracción.

#### TX-06 · Identificación de etapas

**Unidad de revisión.** Ensayo. **Si hay hallazgo.** Advertencia.

TX y TRX se agrupan por sondaje, tipo, año, laboratorio y código base. Las etapas M01A/M01(B) se vinculan. Si coexiste M01 sin letra en el grupo, se emite advertencia y se omiten los controles conjuntos.

**Datos faltantes y excepciones.** Falta una identidad, año o laboratorio utilizables para armar el grupo.

### Rotura

#### ROT-01 · Tipo de rotura

**Unidad de revisión.** Fila. **Si hay hallazgo.** Alerta.

En Geomec se revisa UCS y TX con clases I, II, III, IV y V. En Ingeotest se revisa UCS, CE y TX con Matriz, Estructura o Matriz y estructura. Se admite la variante con «por».

**Datos faltantes y excepciones.** El dato de rotura está vacío o contiene solo un guion. Para laboratorios y tipos sin regla, el control no aplica.

## Combinaciones de litología por proyecto

En las tablas, la coma separa alternativas admitidas para Lito 3. Las expresiones en Lito 1 con barra se leen como compuestas. Si el Excel usa solo uno de los componentes explícitos, se pide revisar la interpretación cuando coincide el resto de esa fila del catálogo. «Varios» e «Intrusivo» representan patrones que pueden requerir confirmación. Una coincidencia explícita tiene prioridad. Se comparan mayúsculas y variantes del guion de forma equivalente, conservando los niveles y guiones bajos.

### Ferrobamba

| Lito 1 | Lito 2 | Lito 3 |
|---|---|---|
| MZB | MZB | MZB_EQ |
| MZB | MZB | MZB_P |
| MBF1 | MBF | MBF1 |
| MBF2 | MBF | MBF2 |
| MBF2 | MBF | MBF_P |
| MZM | MZM | MZM_F |
| MZM | MZM | MZM_M |
| MZH | MZH | MZH_1 |
| MZH | MZH | MZH_2 |
| MZD | MZD | MZD |
| MZQ | MZQ | MZQ |
| AN | AN | LAM |
| LMT | LMT | LMT_M |
| LMT | LMT | LMT_MG |
| LMT | LMT | LMT_S |
| LMT | LMT | LMT_C |
| LMT | LMT | LMT_U |
| SHL | HFL | SHL_MA |
| LMT | GSK | VARIOS |
| LMT | PSK | VARIOS |
| LMT | MSK | VARIOS |
| LMT | ESK | VARIOS |
| LMT | MBC | VARIOS |
| LMT | MBL | VARIOS |
| SHL | HFL | - |
| SND | QZT | - |
| TBX | TBX | TBX |
| HBX | HBX | HBX |
| MBX / VARIOS | MBX | MBX |
| INTRUSIVO | EPG | - |
| INTRUSIVO | EGT | - |

### Chalcobamba

| Lito 1 | Lito 2 | Lito 3 |
|---|---|---|
| INTRUSIVO | EGT | VARIOS |
| INTRUSIVO | EPG | VARIOS |
| LMT | GSK | LMT_M, LMT_S, LMT_U |
| LMT | PSK | LMT_MG, LMT_S, LMT_U |
| LMT | MSK | LMT_MG, LMT_M, LMT_U |
| LMT | ESK | LMT_M, LMT_MG, LMT_U |
| LMT | MBC | LMT_MG, LMT_S, LMT_M |
| LMT | MBL | LMT_MG, LMT_S, LMT_M |
| SHL | HFL | SHL_MA |
| SND | QZT | - |
| DI | DI | DIO_1 |
| DI | DI | DIO_2 |
| DI | DI | DIO_P |
| MZM | MZM | MZM_1 |
| MZM | MZM | MZM_2 |
| MZH | MZH | MZH |
| MZH | MZH | MZH_K |
| MZH | MZH | MZH_J |
| MZB | MZB | MZB_1 |
| MZB | MZB | MZB_2 |
| MZQ | MZQ | MZQ_1A |
| MZQ | MZQ | MZQ_1B |
| MZQ | MZQ | MZQ_2 |
| MZQ | MZQ | MZQ_3A |
| MZQ | MZQ | MZQ_3B |
| LMT | LMT | LMT_M |
| LMT | LMT | LMT_MG |
| LMT | LMT | LMT_S |
| LMT | LMT | LMT_C |
| LMT | LMT | LMT_U |
| TBX | TBX | TBX |
| HBX | HBX | HBX_MM |
| HBX | HBX | HBX_MG |
| HBX | HBX | HBX_MP |
| HBX | HBX | HBX_MI |
| HBX | HBX | HBX_MS |
| HBX | HBX | HBX_P |
| HBX / LMT | HBX | HBX_CM |
| HBX / LMT | HBX | HBX_CG |
| HBX / LMT | HBX | HBX_CP |
| HBX / VARIOS | HBX | HBX_CI |
| HBX / SHL | HBX | HBX_CS |
| HBX | HBX | HBX_U |
| MBX / VARIOS | MBX | MBX |


## Ejemplos para comprobar los cálculos

- **Longitud (INT-02).** Desde 10,00 m hasta 10,45 m implica una longitud calculada de 0,45 m. Una longitud registrada de 0,46 m está dentro de la tolerancia de 0,01 m.
- **Compresión uniaxial (UCS-03).** Con un diámetro de 5 cm y una carga de 200 kN, el área es aproximadamente 19,635 cm² y la resistencia calculada es 101,86 MPa. Se admite una diferencia aproximada de 2,55 MPa respecto a ese valor.
- **Tracción indirecta (TI-02).** Una resistencia de 10 MPa equivale a 101,97 kg/cm². Se admite una diferencia de hasta 0,01 kg/cm².
- **Corte directo (CD-08).** Si los pares (σn, τ) en MPa son `(1, 0.7)`, `(2, 1.2)` y `(3, 1.7)`, la regresión da c = 0,20 MPa, φ ≈ 26,57° y R² = 1. El control contrasta c y φ contra los valores registrados en las etapas.

## Alcance de esta versión

Se revisa un solo libro de **Ferrobamba** o **Chalcobamba**. La revisión se basa en la consistencia de los datos disponibles. El Factor K, el proyecto Charcas, la comparación con informes o planillas adicionales y la reevaluación avanzada de Hoek–Brown y Mohr–Coulomb quedan fuera de los controles actuales. Para propiedades físicas se aplican los controles comunes, como identificación, intervalo y litología.
