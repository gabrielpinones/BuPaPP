export function serializeTripBrief(trip) {
  return {
    id: trip.id,
    sequence: trip.sequence,
    routeId: trip.routeId,
    scheduledStart: trip.scheduledStart,
    actualStart: trip.actualStart,
    actualEnd: trip.actualEnd,
    status: trip.status,
    endReason: trip.endReason,
    cancelReason: trip.cancelReason,
    reasonNote: trip.reasonNote,
    startDelayMin: trip.startDelayMin,
  };
}

export function serializeShift(shift, { withJustification = false } = {}) {
  return {
    id: shift.id,
    status: shift.status,
    scheduledStart: shift.scheduledStart,
    scheduledEnd: shift.scheduledEnd,
    actualStart: shift.actualStart,
    actualEnd: shift.actualEnd,
    startDelayMin: shift.startDelayMin,
    endedEarly: shift.endedEarly,
    vehicle: shift.Vehicle
      ? { id: shift.Vehicle.id, identifier: shift.Vehicle.identifier, status: shift.Vehicle.status }
      : null,
    ...(withJustification ? { justification: shift.justification } : {}),
    trips: (shift.Trips ?? []).map(serializeTripBrief),
  };
}

export function serializeIncident(incident) {
  return {
    id: incident.id,
    type: incident.type,
    severity: incident.severity,
    description: incident.description,
    photoUrl: incident.photoUrl,
    status: incident.status,
    tripId: incident.tripId,
    vehicleId: incident.vehicleId,
    reportedAt: incident.reportedAt,
  };
}
