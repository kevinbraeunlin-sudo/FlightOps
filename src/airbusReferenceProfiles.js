// Provisional external reference dimensions, not a native movement or dispatch profile.
const rows=[
 ["a350-900ulr",66.8,64.75,"https://www.aircraft.airbus.com/en/aircraft/a350/a350-900",{}],
  [
    "a220-100",
    35,
    35.1,
    "https://www.aircraft.airbus.com/en/aircraft/a220/a220-100",
    {}
  ],
  [
    "a319neo",
    33.84,
    35.8,
    "https://learningzone.eurocontrol.int/Ilp/Customs/ATCPFDB/details.aspx?ICAO=A19N",
    {}
  ],
  [
    "a321lr",
    44.51,
    35.8,
    "https://www.aircraft.airbus.com/en/aircraft/a320-family/a321neo",
    {
      "mtowKg": 97000,
      "rangeNm": 4000,
      "maxPassengers": 244
    }
  ],
  [
    "a321xlr",
    44.51,
    35.8,
    "https://www.aircraft.airbus.com/en/aircraft/a320-family/a321xlr",
    {
      "mtowKg": 101500,
      "rangeNm": 4700,
      "maxPassengers": 244
    }
  ],
  [
    "a340-200",
    59.42,
    60.3,
    "https://planesizes.com/families/airbus-a340/",
    {
      "mtowKg": 275000
    }
  ],
  [
    "a340-300",
    63.69,
    60.3,
    "https://planesizes.com/families/airbus-a340/",
    {
      "mtowKg": 276500
    }
  ],
  [
    "a340-500",
    67.93,
    63.45,
    "https://planesizes.com/families/airbus-a340/",
    {
      "mtowKg": 380000
    }
  ],
  [
    "a340-600",
    75.36,
    63.45,
    "https://planesizes.com/families/airbus-a340/",
    {
      "mtowKg": 380000
    }
  ],
  [
    "a300b2",
    53.61,
    44.83,
    "https://planesizes.com/families/airbus-a300/",
    {}
  ],
  [
    "a300b4",
    53.61,
    44.84,
    "https://www.howmany.travel/pages/airplane_models/airbus-a300.php",
    {}
  ],
  [
    "a300-600",
    54.08,
    44.85,
    "https://planesizes.com/families/airbus-a300/",
    {}
  ],
  [
    "a300-600r",
    54.08,
    44.84,
    "https://www.howmany.travel/pages/airplane_models/airbus-a300.php",
    {}
  ],
  [
    "a310-200",
    46.66,
    43.9,
    "https://learningzone.eurocontrol.int/Ilp/Customs/ATCPFDB/details.aspx?ICAO=A310",
    {}
  ],
  [
    "a310-300",
    46.66,
    43.9,
    "https://planesizes.com/families/airbus-a300/",
    {}
  ],
  [
    "a320-100",
    37.57,
    34.1,
    "https://learningzone.eurocontrol.int/Ilp/Customs/ATCPFDB/details.aspx?ICAO=A320",
    {}
  ]
];
// Certified/reference weight sets: all structural limits from the same published variant.
const officialWeights={
 "a350-900ulr":{mtowKg:280000,mlwKg:205000,structuralMzfwKg:192000,maxRampWeightKg:280900,weightVariant:"WV013 ULR",fuelCapacityL:165000,fuelKg:129500,fuelDensityKgL:.785,standardSeating:173,weightSource:"https://aircraft.airbus.com/sites/g/files/jlcbta126/files/2025-07/AC_A350_20250715.pdf#page=40",fuelSource:"https://aircraft.airbus.com/sites/g/files/jlcbta126/files/2025-07/AC_A350_20250715.pdf#page=41",rangeNm:9700},
 "a300b2":{"mtowKg":137000,"mlwKg":127500,"structuralMzfwKg":116500,"maxRampWeightKg":137900,"weightVariant":"A300B2-1C WV00","weightSource":"https://www.easa.europa.eu/en/downloads/17110/en#page=11","weightReferenceStatus":"historical-surrendered-type","weightNote":"EASA A.172 issue 08 reproduces surrendered historic certification. Simulation only."},
 "a300b4":{"mtowKg":150000,"mlwKg":133000,"structuralMzfwKg":122000,"maxRampWeightKg":150900,"weightVariant":"A300B4-103 WV00","weightSource":"https://www.easa.europa.eu/en/downloads/17110/en#page=17","weightReferenceStatus":"type-certificate-reference"},
 "a320-100":{"mtowKg":68000,"mlwKg":63000,"structuralMzfwKg":59000,"maxRampWeightKg":68400,"weightVariant":"A320-111 WV000","weightSource":"https://www.easa.europa.eu/sites/default/files/dfu/EASA-TCDS-A.064_AIRBUS_A318%2C_A319%2C_A320%2C_A321_Single_Aisle-12-12092013.pdf#page=26","weightReferenceStatus":"historical-type-certificate-reference"},
 "a319neo":{"mtowKg":75500,"mlwKg":63900,"structuralMzfwKg":60300,"maxRampWeightKg":75900,"fuelCapacityL":23740,"fuelKg":18636,"fuelDensityKgL":0.785,"weightVariant":"WV055 passenger; no ACT","standardSeating":156,"weightSource":"https://aircraft.airbus.com/sites/g/files/jlcbta126/files/2025-07/AC_A319_20250715.pdf#page=38"},
 "a340-200":{"mtowKg":275000,"mlwKg":185000,"structuralMzfwKg":173000,"maxRampWeightKg":275900,"fuelCapacityL":140640,"fuelKg":110402,"fuelDensityKgL":0.785,"weightVariant":"WV021","standardSeating":303,"weightSource":"https://www.aircraft.airbus.com/sites/g/files/jlcbta126/files/2024-11/AC_A340-200_300_1124.pdf#page=35"},
 "a340-500":{"mtowKg":368000,"mlwKg":240000,"structuralMzfwKg":225000,"maxRampWeightKg":369200,"fuelCapacityL":214808,"fuelKg":168624,"fuelDensityKgL":0.785,"weightVariant":"WV000","weightSource":"https://aircraft.airbus.com/sites/g/files/jlcbta126/files/2024-11/AC_A340-500_600_1124.pdf#page=37"},
 "a300-600":{"mtowKg":165000,"mlwKg":138000,"structuralMzfwKg":130000,"maxRampWeightKg":165900,"emptyWeightKg":86727,"emptyWeightInferred":true,"emptyWeightNote":"Manufacturer estimated operational empty weight, GE CF6-80; cabin configuration varies","fuelCapacityL":62000,"fuelKg":48670,"fuelDensityKgL":0.785,"weightVariant":"A300B4-600 WV000 GE CF6-80, no ACT","standardSeating":274,"weightSource":"https://www.aircraft.airbus.com/sites/default/files/2023-02/Airbus-Commercial-Aircraft-AC-A300-600-Dec-2009.pdf#page=18"},
 "a300-600r":{"mtowKg":171700,"mlwKg":140000,"structuralMzfwKg":130000,"maxRampWeightKg":172600,"emptyWeightKg":88805,"emptyWeightInferred":true,"emptyWeightNote":"Manufacturer estimated operational empty weight, GE CF6-80; cabin configuration varies","fuelCapacityL":68160,"fuelKg":53505,"fuelDensityKgL":0.785,"weightVariant":"A300B4-600R WV004 GE CF6-80","standardSeating":274,"weightSource":"https://www.aircraft.airbus.com/sites/default/files/2023-02/Airbus-Commercial-Aircraft-AC-A300-600-Dec-2009.pdf#page=20"},
 "a310-200":{"mtowKg":138500,"mlwKg":121500,"structuralMzfwKg":111500,"maxRampWeightKg":139400,"emptyWeightKg":79207,"emptyWeightInferred":true,"emptyWeightNote":"Manufacturer estimated operational empty weight, GE CF6-80; cabin configuration varies","fuelCapacityL":61070,"fuelKg":47940,"fuelDensityKgL":0.785,"weightVariant":"WV001 GE CF6-80","standardSeating":237,"weightSource":"https://www.airbus.com/sites/g/files/jlcbta136/files/2021-11/Airbus-Commercial-Aircraft-AC-A310-Dec-2009.pdf#page=19"},
 "a220-100":{mtowKg:63700,mlwKg:54700,structuralMzfwKg:52600,maxRampWeightKg:64200,fuelCapacityL:21805,maxPassengers:135,rangeNm:3600,weightSource:"https://www.aircraft.airbus.com/en/aircraft/a220/a220-100"},
 "a321lr":{mtowKg:97000,mlwKg:79200,structuralMzfwKg:75600,maxRampWeightKg:97400,fuelCapacityL:32940,weightVariant:"WV072",weightSource:"https://aircraft.airbus.com/sites/g/files/jlcbta126/files/2024-06/AC_A321_0624.pdf"},
 "a321xlr":{mtowKg:101000,mlwKg:79200,structuralMzfwKg:75600,maxRampWeightKg:101400,weightVariant:"WV100 (June 2024); newer 101.5t marketing figure not mixed with this set",weightSource:"https://aircraft.airbus.com/sites/g/files/jlcbta126/files/2024-06/AC_A321_0624.pdf"},
 "a340-300":{mtowKg:275000,mlwKg:192000,structuralMzfwKg:180000,maxRampWeightKg:275900,weightVariant:"WV024",fuelCapacityL:140640,fuelKg:110402,fuelDensityKgL:.785,standardSeating:335,weightSource:"https://www.aircraft.airbus.com/sites/g/files/jlcbta126/files/2025-12/AC_A340-200-300_20251201.pdf#page=34",fuelSource:"https://www.aircraft.airbus.com/sites/g/files/jlcbta126/files/2025-12/AC_A340-200-300_20251201.pdf#page=35"},
 "a340-600":{mtowKg:380000,mlwKg:265000,structuralMzfwKg:251000,maxRampWeightKg:381200,weightVariant:"WV101 without forward ACT",fuelCapacityL:198139,fuelKg:155539,fuelDensityKgL:.785,optionalFuelCapacityL:208939,optionalFuelKg:164017,standardSeating:384,weightSource:"https://www.aircraft.airbus.com/sites/default/files/2025-12/AC_A340-500-600.pdf#page=35",fuelSource:"https://www.aircraft.airbus.com/sites/default/files/2025-12/AC_A340-500-600.pdf#page=36"},
 "a310-300":{mtowKg:164000,mlwKg:124000,structuralMzfwKg:116500,maxRampWeightKg:164900,weightVariant:"WV013",weightSource:"https://www.aircraft.airbus.com/sites/default/files/2023-02/Airbus-Commercial-Aircraft-AC-A310-Dec-2009.pdf"}
};
export const AIRBUS_REFERENCE_PROFILES=Object.freeze(Object.fromEntries(rows.map(([id,lengthM,wingspanM,geometrySource,fields])=>[id,Object.freeze({lengthM,wingspanM,geometrySource,dimensionStatus:"provisional-reference",weightSource:fields.mtowKg?geometrySource:null,performanceSource:fields.rangeNm?geometrySource:null,...fields,...(officialWeights[id]||{})})])));
