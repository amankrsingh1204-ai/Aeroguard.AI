export default function MaintenanceTable({ items }) {
  return (
    <div className="card">
      <h3>Maintenance Recommendations</h3>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Engine ID</th>
              <th>RUL</th>
              <th>Priority</th>
              <th>Recommended Cycle</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {(items || []).map((row) => (
              <tr key={row.engine_id}>
                <td>{row.engine_id}</td>
                <td>{row.rul}</td>
                <td>{row.maintenance?.priority}</td>
                <td>{row.maintenance?.recommended_cycle}</td>
                <td>{row.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
